import { and, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  dailyIntelligenceReports,
  tokenAccumulationSignals,
  tokenRegistry,
  topGainerSnapshots,
  trackedWallets,
  walletConnections,
  walletDiscoveries,
  walletEarlyEntryHistory,
  walletMonitoringEvents,
  walletPerformance,
  walletRelationshipGraph,
  walletReputationScores,
  walletResearchReports,
  walletScoringConfigs,
  walletTokenPositions,
  walletTransactions,
  whaleAlerts,
} from '../../src/db/schema.ts';
import type {
  ConfidenceLevel,
  DataCompleteness,
  FullWalletProfileResponse,
  MonitorEventType,
  NextHigherGainerPredictionItem,
  NextHigherGainersResponse,
  PaginatedWalletTransactionsResponse,
  ProfitableHunterResponse,
  ProfitableHunterWalletRow,
  ResearchReportType,
  ScoringConfigDto,
  WalletGraphEdgeDto,
  WalletGraphNodeDto,
  WalletMonitoringEventDto,
  WalletRelationshipGraphResponse,
  WalletReputationDto,
  WalletResearchReportDto,
  WalletTokenPositionDto,
} from '../../src/types/smartWalletPro.ts';
import {
  computeFifoPositions,
  computeWalletIntelligenceScore,
  DEFAULT_SCORING_CONFIG,
  type RawWalletTxForFifo,
} from './smartWalletScoring.ts';
import { dispatchEventsToUserNotifications } from './smartWalletNotifications.ts';

function mapScoringConfig(row: typeof walletScoringConfigs.$inferSelect): ScoringConfigDto {
  return {
    weightRepeatEarlyEntries: Number(row.weightRepeatEarlyEntries),
    weightEarlyEntryTiming: Number(row.weightEarlyEntryTiming),
    weightRealizedProfit: Number(row.weightRealizedProfit),
    weightRiskAdjusted: Number(row.weightRiskAdjusted),
    weightConsistency: Number(row.weightConsistency),
    weightDataTransparency: Number(row.weightDataTransparency),
    minGainThresholdPct: Number(row.minGainThresholdPct),
    minLiquidityUsd: Number(row.minLiquidityUsd),
    minVolumeUsd: Number(row.minVolumeUsd),
    minBuyUsd: Number(row.minBuyUsd),
    minTokensForHighScore: Number(row.minTokensForHighScore),
    minTradesForHighConfidence: Number(row.minTradesForHighConfidence),
    defaultAlertThresholdUsd: Number(row.defaultAlertThresholdUsd),
    whaleAlertThresholdUsd: Number(row.whaleAlertThresholdUsd),
    updatedByEmail: row.updatedByEmail,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getOrInitScoringConfig(): Promise<ScoringConfigDto> {
  await db
    .insert(walletScoringConfigs)
    .values({ configKey: 'primary' })
    .onConflictDoNothing({ target: walletScoringConfigs.configKey });
  const [row] = await db
    .select()
    .from(walletScoringConfigs)
    .where(eq(walletScoringConfigs.configKey, 'primary'))
    .limit(1);
  return row ? mapScoringConfig(row) : DEFAULT_SCORING_CONFIG;
}

export async function updateScoringConfig(
  patch: Partial<ScoringConfigDto>,
  actorEmail: string
): Promise<ScoringConfigDto> {
  await getOrInitScoringConfig();
  const clampInt = (v: unknown, lo: number, hi: number, fallback: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
  };
  const clampNum = (v: unknown, lo: number, hi: number, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
  };
  const cur = await getOrInitScoringConfig();
  const [updated] = await db
    .update(walletScoringConfigs)
    .set({
      weightRepeatEarlyEntries: clampInt(patch.weightRepeatEarlyEntries, 0, 100, cur.weightRepeatEarlyEntries),
      weightEarlyEntryTiming: clampInt(patch.weightEarlyEntryTiming, 0, 100, cur.weightEarlyEntryTiming),
      weightRealizedProfit: clampInt(patch.weightRealizedProfit, 0, 100, cur.weightRealizedProfit),
      weightRiskAdjusted: clampInt(patch.weightRiskAdjusted, 0, 100, cur.weightRiskAdjusted),
      weightConsistency: clampInt(patch.weightConsistency, 0, 100, cur.weightConsistency),
      weightDataTransparency: clampInt(patch.weightDataTransparency, 0, 100, cur.weightDataTransparency),
      minGainThresholdPct: clampNum(patch.minGainThresholdPct, 1, 500, cur.minGainThresholdPct),
      minLiquidityUsd: clampNum(patch.minLiquidityUsd, 0, 100_000_000, cur.minLiquidityUsd),
      minVolumeUsd: clampNum(patch.minVolumeUsd, 0, 500_000_000, cur.minVolumeUsd),
      minBuyUsd: clampNum(patch.minBuyUsd, 0, 10_000_000, cur.minBuyUsd),
      minTokensForHighScore: clampInt(patch.minTokensForHighScore, 1, 20, cur.minTokensForHighScore),
      minTradesForHighConfidence: clampInt(patch.minTradesForHighConfidence, 2, 100, cur.minTradesForHighConfidence),
      defaultAlertThresholdUsd: clampNum(patch.defaultAlertThresholdUsd, 100, 10_000_000, cur.defaultAlertThresholdUsd),
      whaleAlertThresholdUsd: clampNum(patch.whaleAlertThresholdUsd, 1_000, 50_000_000, cur.whaleAlertThresholdUsd),
      updatedByEmail: String(actorEmail || 'admin').slice(0, 160),
      updatedAt: new Date(),
    })
    .where(eq(walletScoringConfigs.configKey, 'primary'))
    .returning();
  return mapScoringConfig(updated);
}

function buildExplorerAddressUrl(chain: string, address: string): string {
  const c = String(chain || '').toLowerCase();
  if (c === 'solana') return `https://solscan.io/account/${address}`;
  if (c === 'bsc' || c === 'bnb') return `https://bscscan.com/address/${address}`;
  if (c === 'base') return `https://basescan.org/address/${address}`;
  if (c === 'arbitrum') return `https://arbiscan.io/address/${address}`;
  if (c === 'polygon') return `https://polygonscan.com/address/${address}`;
  return `https://etherscan.io/address/${address}`;
}

/**
 * Recomputes deterministic FIFO positions, early-entry records, weighted reputation scores,
 * relationship graph edges, and 12-type monitoring events across all real persisted data.
 */
export async function rebuildSmartWalletIntelligence(): Promise<{
  walletsEvaluated: number;
  positionsSaved: number;
  earlyEntriesSaved: number;
  edgesSaved: number;
  eventsSaved: number;
}> {
  const cfg = await getOrInitScoringConfig();
  const [tokens, wallets, txs, discoveries, existingConns, alerts] = await Promise.all([
    db.select().from(tokenRegistry),
    db.select().from(trackedWallets),
    db.select().from(walletTransactions),
    db.select().from(walletDiscoveries),
    db.select().from(walletConnections),
    db.select().from(whaleAlerts),
  ]);

  const priceBySymbol = new Map<string, number>();
  const exchangeBySymbol = new Map<string, string>();
  const tokenGainBySymbol = new Map<string, number>();
  for (const t of tokens) {
    const sym = t.symbol.toUpperCase();
    if (Number(t.priceUsd || 0) > 0) priceBySymbol.set(sym, Number(t.priceUsd));
    exchangeBySymbol.set(
      sym,
      t.isBinanceListed && t.isBybitListed ? 'both' : t.isBinanceListed ? 'binance' : 'bybit'
    );
    tokenGainBySymbol.set(sym, Number(t.change24hPct || 0));
  }

  const txsByWallet = new Map<string, typeof txs>();
  for (const tx of txs) {
    const key = `${tx.walletAddress.toLowerCase()}::${tx.chain.toLowerCase()}`;
    if (!txsByWallet.has(key)) txsByWallet.set(key, []);
    txsByWallet.get(key)!.push(tx);
  }

  const discByWallet = new Map<string, typeof discoveries>();
  for (const d of discoveries) {
    const key = `${d.walletAddress.toLowerCase()}::${d.chain.toLowerCase()}`;
    if (!discByWallet.has(key)) discByWallet.set(key, []);
    discByWallet.get(key)!.push(d);
  }

  let positionsSaved = 0;
  let earlyEntriesSaved = 0;
  let edgesSaved = 0;
  let eventsSaved = 0;

  const walletScoreMap = new Map<string, { score: number; confidence: string; category: string }>();

  for (const w of wallets) {
    const key = `${w.address.toLowerCase()}::${w.chain.toLowerCase()}`;
    const wTxs = txsByWallet.get(key) || [];
    const wDisc = discByWallet.get(key) || [];

    const fifoInput: RawWalletTxForFifo[] = wTxs.map((t) => ({
      tokenSymbol: t.tokenSymbol,
      tokenContract: t.tokenContract,
      chain: t.chain,
      txType: t.txType,
      tokenAmount: Number(t.tokenAmount || 0),
      usdValue: Number(t.usdValue || 0),
      pricePerTokenUsd: Number(t.pricePerTokenUsd || 0),
      isEarlyEntry: Boolean(t.isEarlyEntry),
      isPeakExit: Boolean(t.isPeakExit),
      blockTimestamp: t.blockTimestamp,
    }));

    const positions = computeFifoPositions(fifoInput, priceBySymbol);

    for (const p of positions) {
      await db
        .insert(walletTokenPositions)
        .values({
          walletAddress: w.address,
          chain: w.chain,
          tokenSymbol: p.tokenSymbol,
          tokenContract: p.tokenContract,
          exchange: exchangeBySymbol.get(p.tokenSymbol) || 'both',
          status: p.status,
          totalAcquiredTokens: p.totalAcquiredTokens,
          totalDisposedTokens: p.totalDisposedTokens,
          remainingTokens: p.remainingTokens,
          totalCostBasisUsd: p.totalCostBasisUsd,
          remainingCostBasisUsd: p.remainingCostBasisUsd,
          totalProceedsUsd: p.totalProceedsUsd,
          avgEntryPriceUsd: p.avgEntryPriceUsd,
          avgExitPriceUsd: p.avgExitPriceUsd,
          currentPriceUsd: p.currentPriceUsd,
          realizedPnlUsd: p.realizedPnlUsd,
          unrealizedPnlUsd: p.unrealizedPnlUsd,
          estimatedTotalPnlUsd: p.estimatedTotalPnlUsd,
          roiPct: p.roiPct,
          maxFavorableExcursionPct: p.maxFavorableExcursionPct,
          maxAdverseExcursionPct: p.maxAdverseExcursionPct,
          holdingDurationHours: p.holdingDurationHours,
          buyCount: p.buyCount,
          sellCount: p.sellCount,
          transferCount: p.transferCount,
          wasEarlyEntry: p.wasEarlyEntry,
          dataStatus: p.dataStatus,
          accountingMethod: 'FIFO',
          firstAcquiredAt: p.firstAcquiredAt,
          lastActivityAt: p.lastActivityAt,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [
            walletTokenPositions.walletAddress,
            walletTokenPositions.chain,
            walletTokenPositions.tokenSymbol,
          ],
          set: {
            status: p.status,
            totalAcquiredTokens: p.totalAcquiredTokens,
            totalDisposedTokens: p.totalDisposedTokens,
            remainingTokens: p.remainingTokens,
            totalCostBasisUsd: p.totalCostBasisUsd,
            remainingCostBasisUsd: p.remainingCostBasisUsd,
            totalProceedsUsd: p.totalProceedsUsd,
            avgEntryPriceUsd: p.avgEntryPriceUsd,
            avgExitPriceUsd: p.avgExitPriceUsd,
            currentPriceUsd: p.currentPriceUsd,
            realizedPnlUsd: p.realizedPnlUsd,
            unrealizedPnlUsd: p.unrealizedPnlUsd,
            estimatedTotalPnlUsd: p.estimatedTotalPnlUsd,
            roiPct: p.roiPct,
            maxFavorableExcursionPct: p.maxFavorableExcursionPct,
            maxAdverseExcursionPct: p.maxAdverseExcursionPct,
            holdingDurationHours: p.holdingDurationHours,
            buyCount: p.buyCount,
            sellCount: p.sellCount,
            transferCount: p.transferCount,
            wasEarlyEntry: p.wasEarlyEntry,
            dataStatus: p.dataStatus,
            lastActivityAt: p.lastActivityAt,
            updatedAt: new Date(),
          },
        });
      positionsSaved += 1;
    }

    // Early entry evidence rows from discoveries
    const earlyTokensSet = new Set<string>();
    for (const d of wDisc) {
      if (d.wasEarlyBuyer) earlyTokensSet.add(d.tokenSymbol.toUpperCase());
      const curPrice = priceBySymbol.get(d.tokenSymbol.toUpperCase()) || Number(d.peakPriceUsd || 0);
      const entryP = Number(d.avgBuyPriceUsd || 0);
      const subGain =
        Number(d.tokenGainPctAtDiscovery || 0) ||
        (entryP > 0 && d.peakPriceUsd > 0 ? ((d.peakPriceUsd - entryP) / entryP) * 100 : 0);
      const holdingBehavior =
        d.sellAmountUsd <= 0
          ? 'held'
          : d.sellAmountUsd >= d.buyAmountUsd * 0.85
          ? 'exited'
          : 'partial_exit';
      const timingScore = d.wasEarlyBuyer
        ? Math.min(100, Math.max(45, 50 + subGain * 0.6))
        : Math.min(50, Math.max(10, 20 + subGain * 0.3));

      await db
        .insert(walletEarlyEntryHistory)
        .values({
          walletAddress: w.address,
          chain: w.chain,
          tokenSymbol: d.tokenSymbol.toUpperCase(),
          tokenContract: d.tokenContract,
          exchange: d.exchange || 'both',
          windowDays: d.windowDays,
          entryPriceUsd: entryP,
          observedPeakPriceUsd: Number(d.peakPriceUsd || 0),
          currentPriceUsd: curPrice,
          entryBuyUsd: Number(d.buyAmountUsd || 0),
          subsequentGainPct: subGain,
          realizedPnlUsd: Number(d.estimatedRealizedPnlUsd || 0),
          holdingBehavior,
          timingScore,
          dataStatus: entryP > 0 && d.buyAmountUsd > 0 ? 'PARTIAL' : 'INSUFFICIENT DATA',
          firstEntryAt: d.discoveredAt,
          evaluatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [
            walletEarlyEntryHistory.walletAddress,
            walletEarlyEntryHistory.chain,
            walletEarlyEntryHistory.tokenSymbol,
            walletEarlyEntryHistory.windowDays,
          ],
          set: {
            currentPriceUsd: curPrice,
            subsequentGainPct: subGain,
            realizedPnlUsd: Number(d.estimatedRealizedPnlUsd || 0),
            holdingBehavior,
            timingScore,
            evaluatedAt: new Date(),
          },
        });
      earlyEntriesSaved += 1;
    }

    const repeatEarlyTokens = new Set<string>();
    for (const p of positions) {
      if (p.wasEarlyEntry && (p.estimatedTotalPnlUsd >= 0 || (tokenGainBySymbol.get(p.tokenSymbol) || 0) >= cfg.minGainThresholdPct)) {
        repeatEarlyTokens.add(p.tokenSymbol);
      }
    }
    for (const d of wDisc) {
      if (d.wasEarlyBuyer && Number(d.tokenGainPctAtDiscovery || 0) >= cfg.minGainThresholdPct) {
        repeatEarlyTokens.add(d.tokenSymbol.toUpperCase());
      }
    }

    const scored = computeWalletIntelligenceScore(
      {
        positions,
        earlyEntriesCount: Math.max(earlyTokensSet.size, positions.filter((p) => p.wasEarlyEntry).length),
        repeatEarlyTokensCount: repeatEarlyTokens.size,
        totalBuyVolumeUsd: Number(w.totalBuyVolumeUsd || 0),
        estimatedPortfolioUsd: Number(w.estimatedPortfolioUsd || 0),
        isExchangeWallet: Boolean(w.isExchangeWallet),
        lastActiveAt: w.lastActiveAt,
        firstSeenAt: w.firstSeenAt,
      },
      cfg
    );

    await db
      .insert(walletReputationScores)
      .values({
        walletAddress: w.address,
        chain: w.chain,
        intelligenceScore: scored.intelligenceScore,
        confidenceLevel: scored.confidenceLevel,
        primaryClassification: scored.primaryClassification,
        classificationsJson: scored.classifications,
        scoreRepeatEarly: scored.scoreRepeatEarly,
        scoreEarlyTiming: scored.scoreEarlyTiming,
        scoreRealizedProfit: scored.scoreRealizedProfit,
        scoreRiskAdjusted: scored.scoreRiskAdjusted,
        scoreConsistency: scored.scoreConsistency,
        scoreTransparency: scored.scoreTransparency,
        evaluatedTokensCount: positions.length,
        evaluatedTradesCount: positions.reduce((s, p) => s + p.buyCount + p.sellCount, 0),
        realizedPnlUsd: scored.realizedPnlUsd,
        unrealizedPnlUsd: scored.unrealizedPnlUsd,
        winRatePct: scored.winRatePct,
        scoreRationale: scored.rationale,
        dataCompleteness: scored.dataCompleteness,
        evaluatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [walletReputationScores.walletAddress, walletReputationScores.chain],
        set: {
          intelligenceScore: scored.intelligenceScore,
          confidenceLevel: scored.confidenceLevel,
          primaryClassification: scored.primaryClassification,
          classificationsJson: scored.classifications,
          scoreRepeatEarly: scored.scoreRepeatEarly,
          scoreEarlyTiming: scored.scoreEarlyTiming,
          scoreRealizedProfit: scored.scoreRealizedProfit,
          scoreRiskAdjusted: scored.scoreRiskAdjusted,
          scoreConsistency: scored.scoreConsistency,
          scoreTransparency: scored.scoreTransparency,
          evaluatedTokensCount: positions.length,
          evaluatedTradesCount: positions.reduce((s, p) => s + p.buyCount + p.sellCount, 0),
          realizedPnlUsd: scored.realizedPnlUsd,
          unrealizedPnlUsd: scored.unrealizedPnlUsd,
          winRatePct: scored.winRatePct,
          scoreRationale: scored.rationale,
          dataCompleteness: scored.dataCompleteness,
          evaluatedAt: new Date(),
        },
      });

    await db
      .update(trackedWallets)
      .set({
        confidenceLevel: scored.confidenceLevel,
        dataCompleteness: scored.dataCompleteness,
        updatedAt: new Date(),
      })
      .where(eq(trackedWallets.id, w.id));

    walletScoreMap.set(key, {
      score: scored.intelligenceScore,
      confidence: scored.confidenceLevel,
      category: scored.primaryClassification,
    });
  }

  // Sync relationship graph edges from wallet_connections + timing co-accumulation
  for (const c of existingConns) {
    const edgeType =
      c.relationType === 'exchange_flow'
        ? 'common_exchange_dest'
        : c.relationType === 'transaction_linked'
        ? 'direct_transfer'
        : 'co_accumulation';
    const confScore =
      edgeType === 'direct_transfer' ? 78 : edgeType === 'common_exchange_dest' ? 62 : 54;
    const confLabel = confScore >= 75 ? 'High' : confScore >= 55 ? 'Medium' : 'Low';
    await db
      .insert(walletRelationshipGraph)
      .values({
        sourceWallet: c.sourceWallet,
        targetWallet: c.targetWallet,
        chain: c.chain,
        tokenSymbol: c.tokenSymbol,
        edgeType,
        interactionCount: c.transferCount,
        totalUsdMoved: Number(c.totalUsdMoved || 0),
        confidenceScore: confScore,
        confidenceLabel: confLabel,
        evidenceNote:
          'Transaction-linked or behaviourally associated addresses — not confirmed common ownership.',
        firstSeenAt: c.createdAt,
        lastSeenAt: c.lastSeenAt,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [
          walletRelationshipGraph.sourceWallet,
          walletRelationshipGraph.targetWallet,
          walletRelationshipGraph.chain,
          walletRelationshipGraph.tokenSymbol,
          walletRelationshipGraph.edgeType,
        ],
        set: {
          interactionCount: c.transferCount,
          totalUsdMoved: Number(c.totalUsdMoved || 0),
          confidenceScore: confScore,
          confidenceLabel: confLabel,
          lastSeenAt: c.lastSeenAt,
          updatedAt: new Date(),
        },
      });
    edgesSaved += 1;
  }

  // Generate typed monitoring events (12 event types) from real transactions & alerts
  for (const tx of txs.slice(0, 120)) {
    const usd = Number(tx.usdValue || 0);
    const meta = walletScoreMap.get(`${tx.walletAddress.toLowerCase()}::${tx.chain.toLowerCase()}`) || {
      score: 45,
      confidence: 'Low',
      category: 'Tracked Wallet',
    };

    let eventType: MonitorEventType | null = null;
    let severity: 'critical' | 'high' | 'medium' | 'info' = 'medium';
    let title = '';
    let note = 'On-chain observation only; exchange deposits do not confirm a sale occurred.';

    if (tx.txType === 'exchange_inflow') {
      eventType = 'EXCHANGE_DEPOSIT';
      severity = usd >= cfg.whaleAlertThresholdUsd ? 'critical' : 'high';
      title = `${tx.tokenSymbol} deposit to ${tx.exchangeTag || 'exchange'}`;
    } else if (tx.txType === 'exchange_outflow') {
      eventType = 'EXCHANGE_WITHDRAWAL';
      severity = usd >= cfg.whaleAlertThresholdUsd ? 'high' : 'medium';
      title = `${tx.tokenSymbol} withdrawal from ${tx.exchangeTag || 'exchange'}`;
    } else if (tx.txType === 'buy' && usd >= cfg.whaleAlertThresholdUsd) {
      eventType = 'LARGE_PURCHASE';
      severity = 'high';
      title = `Large ${tx.tokenSymbol} purchase ($${Math.round(usd).toLocaleString()})`;
      note = 'Large on-chain buy observed; does not guarantee future price appreciation.';
    } else if (tx.txType === 'buy' && tx.isEarlyEntry) {
      eventType = 'EARLY_ENTRY_BREAKOUT';
      severity = 'medium';
      title = `Early entry buy in ${tx.tokenSymbol}`;
      note = 'Wallet acquired token early relative to observed gainer window.';
    } else if (tx.txType === 'buy' && usd >= cfg.defaultAlertThresholdUsd) {
      eventType = 'NEW_TOKEN_BUY';
      severity = 'info';
      title = `Tracked buy in ${tx.tokenSymbol}`;
      note = 'Observed swap buy in tracked DEX pool.';
    } else if (tx.txType === 'sell' && tx.isPeakExit) {
      eventType = 'FULL_EXIT';
      severity = 'high';
      title = `Notable exit sell in ${tx.tokenSymbol}`;
      note = 'Swap disposal observed near local price peak.';
    } else if (tx.txType === 'sell' && usd >= cfg.defaultAlertThresholdUsd) {
      eventType = 'PARTIAL_SALE';
      severity = 'medium';
      title = `Tracked sell in ${tx.tokenSymbol}`;
      note = 'Observed swap disposal on DEX.';
    } else if (tx.txType === 'transfer' && usd >= cfg.defaultAlertThresholdUsd) {
      eventType = 'LARGE_TRANSFER';
      severity = 'medium';
      title = `Large ${tx.tokenSymbol} wallet transfer`;
      note = 'Wallet-to-wallet transfer; does not create realized PnL.';
    }

    if (!eventType) continue;
    const eventKey = `tx:${tx.txHash}:${tx.walletAddress}:${eventType}`;
    await db
      .insert(walletMonitoringEvents)
      .values({
        eventKey,
        eventType,
        severity,
        chain: tx.chain,
        walletAddress: tx.walletAddress,
        walletCategory: meta.category,
        tokenSymbol: tx.tokenSymbol,
        tokenContract: tx.tokenContract,
        exchangeTag: tx.exchangeTag,
        counterpartyAddress: tx.counterpartyAddress,
        amountTokens: Number(tx.tokenAmount || 0),
        usdValue: usd,
        intelligenceScore: meta.score,
        confidenceLevel: meta.confidence,
        title,
        summary: `${meta.category} executed ${eventType.replace(/_/g, ' ').toLowerCase()} of ${Number(tx.tokenAmount || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${tx.tokenSymbol} (~$${Math.round(usd).toLocaleString()}) on ${tx.chain}.`,
        interpretationNote: note,
        txHash: tx.txHash,
        explorerUrl: tx.explorerTxUrl || buildExplorerAddressUrl(tx.chain, tx.walletAddress),
        detectedAt: tx.blockTimestamp,
      })
      .onConflictDoNothing({ target: walletMonitoringEvents.eventKey });
    eventsSaved += 1;
  }

  // Also lift multi-wallet / whale alerts into unified monitoring feed
  for (const a of alerts.slice(0, 40)) {
    const eventType: MonitorEventType =
      a.alertType === 'exchange_inflow'
        ? 'EXCHANGE_DEPOSIT'
        : a.alertType === 'exchange_outflow'
        ? 'EXCHANGE_WITHDRAWAL'
        : a.alertType === 'multi_wallet_move'
        ? 'MULTI_WALLET_CONFLUENCE'
        : a.alertType === 'whale_accumulation'
        ? 'REPEAT_ACCUMULATION'
        : 'LARGE_TRANSFER';
    const eventKey = `alert:${a.alertKey}`;
    await db
      .insert(walletMonitoringEvents)
      .values({
        eventKey,
        eventType,
        severity: a.severity === 'critical' ? 'critical' : a.severity === 'high' ? 'high' : 'medium',
        chain: a.chain,
        walletAddress: a.walletAddress || 'multiple-tracked-wallets',
        walletCategory: a.alertType === 'multi_wallet_move' ? 'Multi-Wallet Group' : 'Whale Wallet',
        tokenSymbol: a.tokenSymbol,
        exchangeTag: a.exchangeTag,
        counterpartyAddress: a.counterpartyAddress,
        amountTokens: Number(a.amountTokens || 0),
        usdValue: Number(a.usdValue || 0),
        intelligenceScore: 70,
        confidenceLevel: 'Medium',
        title: a.title,
        summary: a.summary,
        interpretationNote: a.interpretationNote,
        txHash: a.txHash,
        explorerUrl: a.explorerUrl,
        detectedAt: a.detectedAt,
      })
      .onConflictDoNothing({ target: walletMonitoringEvents.eventKey });
    eventsSaved += 1;
  }

  return {
    walletsEvaluated: wallets.length,
    positionsSaved,
    earlyEntriesSaved,
    edgesSaved,
    eventsSaved,
  };
}

export async function getProfitableWalletHunter(params: {
  windowDays?: number;
  dateFrom?: string;
  dateTo?: string;
  exchange?: string;
  chain?: string;
  minScore?: number;
  minBuyUsd?: number;
  confidence?: string;
  classification?: string;
  search?: string;
  sortBy?: string;
}): Promise<ProfitableHunterResponse> {
  const cfg = await getOrInitScoringConfig();
  const windowDays = Math.max(1, Math.min(365, Number(params.windowDays || 7)));
  const now = new Date();
  const toDate = params.dateTo ? new Date(params.dateTo) : now;
  const fromDate = params.dateFrom
    ? new Date(params.dateFrom)
    : new Date(toDate.getTime() - windowDays * 86_400_000);

  const validFrom = Number.isNaN(fromDate.getTime())
    ? new Date(now.getTime() - 7 * 86_400_000)
    : fromDate;
  const validTo = Number.isNaN(toDate.getTime()) ? now : toDate;

  const [wallets, reps, positions, earlyEntries, discoveries, tokens] = await Promise.all([
    db.select().from(trackedWallets),
    db.select().from(walletReputationScores),
    db.select().from(walletTokenPositions),
    db.select().from(walletEarlyEntryHistory),
    db.select().from(walletDiscoveries),
    db.select().from(tokenRegistry),
  ]);

  // If reputation table is empty, trigger an initial deterministic rebuild automatically
  if (wallets.length > 0 && reps.length === 0) {
    await rebuildSmartWalletIntelligence();
    return getProfitableWalletHunter(params);
  }

  const repMap = new Map(
    reps.map((r) => [`${r.walletAddress.toLowerCase()}::${r.chain.toLowerCase()}`, r])
  );
  const posByWallet = new Map<string, typeof positions>();
  for (const p of positions) {
    const k = `${p.walletAddress.toLowerCase()}::${p.chain.toLowerCase()}`;
    if (!posByWallet.has(k)) posByWallet.set(k, []);
    posByWallet.get(k)!.push(p);
  }
  const discByWallet = new Map<string, typeof discoveries>();
  for (const d of discoveries) {
    const k = `${d.walletAddress.toLowerCase()}::${d.chain.toLowerCase()}`;
    if (!discByWallet.has(k)) discByWallet.set(k, []);
    discByWallet.get(k)!.push(d);
  }
  const earlyByWallet = new Map<string, typeof earlyEntries>();
  for (const e of earlyEntries) {
    const k = `${e.walletAddress.toLowerCase()}::${e.chain.toLowerCase()}`;
    if (!earlyByWallet.has(k)) earlyByWallet.set(k, []);
    earlyByWallet.get(k)!.push(e);
  }

  const exFilter = String(params.exchange || 'all').toLowerCase();
  const chainFilter = String(params.chain || '').toLowerCase().trim();
  const confFilter = String(params.confidence || '').toLowerCase().trim();
  const classFilter = String(params.classification || '').toLowerCase().trim();
  const q = String(params.search || '').toLowerCase().trim();
  const minScore = Number(params.minScore || 0);
  const minBuyUsd = Number(params.minBuyUsd || 0);

  const matchedTokens = tokens.filter((t) => {
    if (exFilter === 'binance' && !t.isBinanceListed) return false;
    if (exFilter === 'bybit' && !t.isBybitListed) return false;
    if (exFilter === 'both' && !(t.isBinanceListed && t.isBybitListed)) return false;
    if (chainFilter && t.chain.toLowerCase() !== chainFilter) return false;
    return true;
  });
  const allowedSymbols = new Set(matchedTokens.map((t) => t.symbol.toUpperCase()));

  const rows: ProfitableHunterWalletRow[] = [];
  const repeatMatrix: ProfitableHunterResponse['repeatBuyerMatrix'] = [];

  for (const w of wallets) {
    if (chainFilter && w.chain.toLowerCase() !== chainFilter) continue;
    const k = `${w.address.toLowerCase()}::${w.chain.toLowerCase()}`;
    const rep = repMap.get(k);
    const wPos = posByWallet.get(k) || [];
    const wDisc = discByWallet.get(k) || [];
    const wEarly = earlyByWallet.get(k) || [];

    // Check exchange filter via wallet's tokens
    const walletTokens = new Set<string>();
    for (const p of wPos) walletTokens.add(p.tokenSymbol.toUpperCase());
    for (const d of wDisc) walletTokens.add(d.tokenSymbol.toUpperCase());
    if (exFilter !== 'all' && allowedSymbols.size > 0) {
      const hasMatch = Array.from(walletTokens).some((s) => allowedSymbols.has(s));
      if (!hasMatch) continue;
    }

    const totalBuyUsd = Math.max(
      Number(w.totalBuyVolumeUsd || 0),
      wDisc.reduce((s, d) => s + Number(d.buyAmountUsd || 0), 0)
    );
    if (totalBuyUsd < minBuyUsd) continue;

    const intelScore = rep ? Number(rep.intelligenceScore) : Number(w.intelligenceScore || 0);
    if (intelScore < minScore) continue;

    const conf = (rep?.confidenceLevel || w.confidenceLevel || 'Low') as ConfidenceLevel;
    if (confFilter && confFilter !== 'all' && conf.toLowerCase() !== confFilter) continue;

    const primaryClass = rep?.primaryClassification || w.primaryCategory;
    const classes = Array.isArray(rep?.classificationsJson)
      ? (rep!.classificationsJson as string[])
      : [primaryClass];
    if (
      classFilter &&
      classFilter !== 'all' &&
      !classes.some((c) => c.toLowerCase().includes(classFilter)) &&
      !primaryClass.toLowerCase().includes(classFilter)
    ) {
      continue;
    }

    if (q) {
      const hay = `${w.address} ${w.chain} ${primaryClass} ${Array.from(walletTokens).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }

    const earlyTokenSet = new Set<string>();
    const repeatWinSet = new Set<string>();
    for (const e of wEarly) {
      earlyTokenSet.add(e.tokenSymbol.toUpperCase());
      if (Number(e.subsequentGainPct || 0) >= cfg.minGainThresholdPct) {
        repeatWinSet.add(e.tokenSymbol.toUpperCase());
      }
    }
    for (const p of wPos) {
      if (p.wasEarlyEntry) earlyTokenSet.add(p.tokenSymbol.toUpperCase());
      if (p.estimatedTotalPnlUsd > 0 && p.buyCount > 0) repeatWinSet.add(p.tokenSymbol.toUpperCase());
    }

    const realized = rep ? Number(rep.realizedPnlUsd) : 0;
    const unrealized = rep ? Number(rep.unrealizedPnlUsd) : 0;

    rows.push({
      walletAddress: w.address,
      chain: w.chain,
      primaryClassification: primaryClass,
      classifications: classes,
      intelligenceScore: intelScore,
      confidenceLevel: conf,
      dataCompleteness: (rep?.dataCompleteness || w.dataCompleteness || 'PARTIAL') as DataCompleteness,
      estimatedPortfolioUsd: Number(w.estimatedPortfolioUsd || 0),
      realizedPnlUsd: realized,
      unrealizedPnlUsd: unrealized,
      estimatedTotalPnlUsd: realized + unrealized,
      winRatePct: rep ? Number(rep.winRatePct) : 0,
      earlyEntryTokens: Array.from(earlyTokenSet),
      earlyEntryCount: earlyTokenSet.size,
      repeatWinnerTokens: Array.from(repeatWinSet),
      tokensEvaluated: Math.max(walletTokens.size, rep?.evaluatedTokensCount || 0),
      totalTrades: rep?.evaluatedTradesCount || w.tradeCount,
      totalBuyUsd,
      isMonitored: Boolean(w.isMonitored),
      explorerUrl: w.explorerUrl || buildExplorerAddressUrl(w.chain, w.address),
      lastActiveAt: w.lastActiveAt.toISOString(),
      scoreBreakdown: {
        repeatEarly: rep ? Number(rep.scoreRepeatEarly) : 0,
        earlyTiming: rep ? Number(rep.scoreEarlyTiming) : 0,
        realizedProfit: rep ? Number(rep.scoreRealizedProfit) : 0,
        riskAdjusted: rep ? Number(rep.scoreRiskAdjusted) : 0,
        consistency: rep ? Number(rep.scoreConsistency) : 0,
        transparency: rep ? Number(rep.scoreTransparency) : 0,
      },
      rationale: rep?.scoreRationale || 'Deterministic evaluation from observed on-chain swaps.',
    });

    if (wDisc.length >= 2 || walletTokens.size >= 2) {
      const bySym = new Map<string, { symbol: string; exchange: string; buyUsd: number; gainPct: number; early: boolean }>();
      for (const d of wDisc) {
        const sym = d.tokenSymbol.toUpperCase();
        const prev = bySym.get(sym);
        bySym.set(sym, {
          symbol: sym,
          exchange: d.exchange,
          buyUsd: Math.max(prev?.buyUsd || 0, Number(d.buyAmountUsd || 0)),
          gainPct: Math.max(prev?.gainPct || 0, Number(d.tokenGainPctAtDiscovery || 0)),
          early: Boolean(prev?.early || d.wasEarlyBuyer),
        });
      }
      const list = Array.from(bySym.values());
      if (list.length >= 2) {
        repeatMatrix.push({
          walletAddress: w.address,
          chain: w.chain,
          tokens: list.slice(0, 6),
          tokenCount: list.length,
          totalBuyUsd: list.reduce((s, x) => s + x.buyUsd, 0),
          avgGainPct: list.reduce((s, x) => s + x.gainPct, 0) / list.length,
        });
      }
    }
  }

  const sortBy = String(params.sortBy || 'score');
  rows.sort((a, b) => {
    if (sortBy === 'pnl') return b.estimatedTotalPnlUsd - a.estimatedTotalPnlUsd;
    if (sortBy === 'realized') return b.realizedPnlUsd - a.realizedPnlUsd;
    if (sortBy === 'buy') return b.totalBuyUsd - a.totalBuyUsd;
    if (sortBy === 'tokens') return b.tokensEvaluated - a.tokensEvaluated;
    if (sortBy === 'early') return b.earlyEntryCount - a.earlyEntryCount;
    return b.intelligenceScore - a.intelligenceScore || b.estimatedTotalPnlUsd - a.estimatedTotalPnlUsd;
  });

  repeatMatrix.sort((a, b) => b.tokenCount - a.tokenCount || b.totalBuyUsd - a.totalBuyUsd);

  return {
    windowLabel: params.dateFrom && params.dateTo ? 'Custom Range' : `${windowDays}D`,
    dateFrom: validFrom.toISOString(),
    dateTo: validTo.toISOString(),
    exchangeFilter: exFilter,
    config: cfg,
    stats: {
      totalCandidates: rows.length,
      highConfidenceCount: rows.filter((r) => r.confidenceLevel === 'High').length,
      repeatEarlyBuyers: rows.filter((r) => r.earlyEntryCount >= 2 || r.tokensEvaluated >= 2).length,
      monitoredCount: rows.filter((r) => r.isMonitored).length,
      tokensMatched: matchedTokens.length,
      avgIntelligenceScore:
        rows.length > 0 ? rows.reduce((s, r) => s + r.intelligenceScore, 0) / rows.length : 0,
      totalRealizedPnlUsd: rows.reduce((s, r) => s + r.realizedPnlUsd, 0),
      totalUnrealizedPnlUsd: rows.reduce((s, r) => s + r.unrealizedPnlUsd, 0),
    },
    wallets: rows.slice(0, 150),
    repeatBuyerMatrix: repeatMatrix.slice(0, 30),
    coverageNote:
      'Ranked from CoinMarketCap coins cross-filtered to Binance/Bybit spot markets with verified DEX swap histories. Partial histories are flagged as PARTIAL or INSUFFICIENT DATA rather than fabricated.',
  };
}

export async function getFullWalletProfile(
  address: string,
  chain?: string
): Promise<FullWalletProfileResponse | null> {
  const cleanAddr = String(address || '').trim();
  const whereClause = chain
    ? and(ilike(trackedWallets.address, cleanAddr), ilike(trackedWallets.chain, chain))
    : ilike(trackedWallets.address, cleanAddr);
  const [w] = await db.select().from(trackedWallets).where(whereClause).limit(1);
  if (!w) return null;

  const [repRows, posRows, earlyRows, relRows, evtRows, txRows, perfRows, discRows] = await Promise.all([
    db
      .select()
      .from(walletReputationScores)
      .where(and(eq(walletReputationScores.walletAddress, w.address), eq(walletReputationScores.chain, w.chain)))
      .limit(1),
    db
      .select()
      .from(walletTokenPositions)
      .where(and(eq(walletTokenPositions.walletAddress, w.address), eq(walletTokenPositions.chain, w.chain)))
      .orderBy(desc(walletTokenPositions.estimatedTotalPnlUsd)),
    db
      .select()
      .from(walletEarlyEntryHistory)
      .where(and(eq(walletEarlyEntryHistory.walletAddress, w.address), eq(walletEarlyEntryHistory.chain, w.chain)))
      .orderBy(desc(walletEarlyEntryHistory.evaluatedAt)),
    db
      .select()
      .from(walletRelationshipGraph)
      .where(or(eq(walletRelationshipGraph.sourceWallet, w.address), eq(walletRelationshipGraph.targetWallet, w.address)))
      .orderBy(desc(walletRelationshipGraph.totalUsdMoved))
      .limit(40),
    db
      .select()
      .from(walletMonitoringEvents)
      .where(eq(walletMonitoringEvents.walletAddress, w.address))
      .orderBy(desc(walletMonitoringEvents.detectedAt))
      .limit(40),
    db
      .select()
      .from(walletTransactions)
      .where(and(eq(walletTransactions.walletAddress, w.address), eq(walletTransactions.chain, w.chain)))
      .orderBy(desc(walletTransactions.blockTimestamp))
      .limit(100),
    db
      .select()
      .from(walletPerformance)
      .where(and(eq(walletPerformance.walletAddress, w.address), eq(walletPerformance.chain, w.chain)))
      .limit(1),
    db
      .select()
      .from(walletDiscoveries)
      .where(and(eq(walletDiscoveries.walletAddress, w.address), eq(walletDiscoveries.chain, w.chain)))
      .orderBy(desc(walletDiscoveries.discoveredAt))
      .limit(30),
  ]);

  const rep = repRows[0] || null;
  const perf = perfRows[0] || null;
  const ageDays = Math.max(0, Math.floor((Date.now() - w.firstSeenAt.getTime()) / 86_400_000));

  const timeline: FullWalletProfileResponse['timeline'] = [];
  for (const t of txRows) {
    const kind =
      t.txType === 'buy'
        ? 'buy'
        : t.txType === 'sell'
        ? 'sell'
        : t.txType.startsWith('exchange_')
        ? 'exchange_flow'
        : 'transfer';
    timeline.push({
      id: `tx-${t.id}`,
      timestamp: t.blockTimestamp.toISOString(),
      kind,
      tokenSymbol: t.tokenSymbol,
      title: `${t.txType.replace(/_/g, ' ').toUpperCase()} · ${t.tokenSymbol}`,
      detail: `${Number(t.tokenAmount || 0).toLocaleString(undefined, { maximumFractionDigits: 4 })} ${t.tokenSymbol} @ $${Number(t.pricePerTokenUsd || 0).toPrecision(4)}`,
      usdValue: Number(t.usdValue || 0),
      explorerUrl: t.explorerTxUrl || buildExplorerAddressUrl(t.chain, w.address),
    });
  }
  for (const d of discRows.slice(0, 12)) {
    timeline.push({
      id: `disc-${d.id}`,
      timestamp: d.discoveredAt.toISOString(),
      kind: 'discovery',
      tokenSymbol: d.tokenSymbol,
      title: `Discovered on ${d.exchange.toUpperCase()} (${d.windowDays}D window)`,
      detail: d.discoveryReason,
      usdValue: Number(d.buyAmountUsd || 0),
    });
  }
  for (const ev of evtRows.slice(0, 12)) {
    timeline.push({
      id: `ev-${ev.id}`,
      timestamp: ev.detectedAt.toISOString(),
      kind: 'alert',
      tokenSymbol: ev.tokenSymbol,
      title: ev.title,
      detail: ev.summary,
      usdValue: Number(ev.usdValue || 0),
      explorerUrl: ev.explorerUrl,
    });
  }
  timeline.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const avgHoldHours =
    posRows.length > 0
      ? posRows.reduce((s, p) => s + Number(p.holdingDurationHours || 0), 0) / posRows.length
      : Number(perf?.avgHoldingHours || 0);

  return {
    wallet: {
      address: w.address,
      chain: w.chain,
      primaryClassification: rep?.primaryClassification || w.primaryCategory,
      classifications: Array.isArray(rep?.classificationsJson)
        ? (rep!.classificationsJson as string[])
        : [w.primaryCategory],
      intelligenceScore: rep ? Number(rep.intelligenceScore) : Number(w.intelligenceScore || 0),
      confidenceLevel: (rep?.confidenceLevel || w.confidenceLevel || 'Low') as ConfidenceLevel,
      dataCompleteness: (rep?.dataCompleteness || w.dataCompleteness || 'PARTIAL') as DataCompleteness,
      estimatedPortfolioUsd: Number(w.estimatedPortfolioUsd || 0),
      totalBuyVolumeUsd: Number(w.totalBuyVolumeUsd || 0),
      totalSellVolumeUsd: Number(w.totalSellVolumeUsd || 0),
      netAccumulatedUsd: Number(w.netAccumulatedUsd || 0),
      tokenConcentrationPct: Number(w.tokenConcentrationPct || 0),
      tradeCount: w.tradeCount,
      tokensSeenCount: w.tokensSeenCount,
      repeatTokenWins: w.repeatTokenWins,
      walletAgeDays: ageDays,
      isMonitored: Boolean(w.isMonitored),
      isExchangeWallet: Boolean(w.isExchangeWallet),
      exchangeTag: w.exchangeTag,
      notes: w.notes,
      explorerUrl: w.explorerUrl || buildExplorerAddressUrl(w.chain, w.address),
      firstSeenAt: w.firstSeenAt.toISOString(),
      lastActiveAt: w.lastActiveAt.toISOString(),
      lastMonitoredAt: w.lastMonitoredAt ? w.lastMonitoredAt.toISOString() : null,
      winRatePct: rep ? Number(rep.winRatePct) : Number(perf?.winRatePct || 0),
      realizedPnlUsd: rep ? Number(rep.realizedPnlUsd) : Number(perf?.realizedPnlUsd || 0),
      unrealizedPnlUsd: rep ? Number(rep.unrealizedPnlUsd) : Number(perf?.unrealizedPnlUsd || 0),
      earlyEntryRatePct: Number(perf?.earlyEntryRatePct || 0),
      avgHoldingHours: Math.round(avgHoldHours * 10) / 10,
      whaleActivityScore: Number(perf?.whaleActivityScore || 0),
    },
    reputation: rep
      ? ({
          walletAddress: rep.walletAddress,
          chain: rep.chain,
          intelligenceScore: Number(rep.intelligenceScore),
          confidenceLevel: rep.confidenceLevel as ConfidenceLevel,
          primaryClassification: rep.primaryClassification,
          classifications: Array.isArray(rep.classificationsJson) ? (rep.classificationsJson as string[]) : [],
          scoreRepeatEarly: Number(rep.scoreRepeatEarly),
          scoreEarlyTiming: Number(rep.scoreEarlyTiming),
          scoreRealizedProfit: Number(rep.scoreRealizedProfit),
          scoreRiskAdjusted: Number(rep.scoreRiskAdjusted),
          scoreConsistency: Number(rep.scoreConsistency),
          scoreTransparency: Number(rep.scoreTransparency),
          evaluatedTokensCount: rep.evaluatedTokensCount,
          evaluatedTradesCount: rep.evaluatedTradesCount,
          realizedPnlUsd: Number(rep.realizedPnlUsd),
          unrealizedPnlUsd: Number(rep.unrealizedPnlUsd),
          winRatePct: Number(rep.winRatePct),
          scoreRationale: rep.scoreRationale,
          dataCompleteness: rep.dataCompleteness as DataCompleteness,
          evaluatedAt: rep.evaluatedAt.toISOString(),
        } as WalletReputationDto)
      : null,
    positions: posRows.map(
      (p): WalletTokenPositionDto => ({
        tokenSymbol: p.tokenSymbol,
        chain: p.chain,
        tokenContract: p.tokenContract,
        exchange: p.exchange,
        status: p.status,
        totalAcquiredTokens: Number(p.totalAcquiredTokens),
        totalDisposedTokens: Number(p.totalDisposedTokens),
        remainingTokens: Number(p.remainingTokens),
        totalCostBasisUsd: Number(p.totalCostBasisUsd),
        remainingCostBasisUsd: Number(p.remainingCostBasisUsd),
        totalProceedsUsd: Number(p.totalProceedsUsd),
        avgEntryPriceUsd: Number(p.avgEntryPriceUsd),
        avgExitPriceUsd: Number(p.avgExitPriceUsd),
        currentPriceUsd: Number(p.currentPriceUsd),
        realizedPnlUsd: Number(p.realizedPnlUsd),
        unrealizedPnlUsd: Number(p.unrealizedPnlUsd),
        estimatedTotalPnlUsd: Number(p.estimatedTotalPnlUsd),
        roiPct: Number(p.roiPct),
        maxFavorableExcursionPct: Number(p.maxFavorableExcursionPct),
        maxAdverseExcursionPct: Number(p.maxAdverseExcursionPct),
        holdingDurationHours: Number(p.holdingDurationHours),
        buyCount: p.buyCount,
        sellCount: p.sellCount,
        transferCount: p.transferCount,
        wasEarlyEntry: Boolean(p.wasEarlyEntry),
        dataStatus: p.dataStatus,
        accountingMethod: p.accountingMethod,
        firstAcquiredAt: p.firstAcquiredAt.toISOString(),
        lastActivityAt: p.lastActivityAt.toISOString(),
      })
    ),
    earlyEntries: earlyRows.map((e) => ({
      tokenSymbol: e.tokenSymbol,
      exchange: e.exchange,
      windowDays: e.windowDays,
      entryPriceUsd: Number(e.entryPriceUsd),
      observedPeakPriceUsd: Number(e.observedPeakPriceUsd),
      currentPriceUsd: Number(e.currentPriceUsd),
      entryBuyUsd: Number(e.entryBuyUsd),
      subsequentGainPct: Number(e.subsequentGainPct),
      realizedPnlUsd: Number(e.realizedPnlUsd),
      holdingBehavior: e.holdingBehavior,
      timingScore: Number(e.timingScore),
      dataStatus: e.dataStatus,
      firstEntryAt: e.firstEntryAt.toISOString(),
    })),
    recentEvents: evtRows.map(mapMonitoringEvent),
    relationships: relRows.map(mapGraphEdge),
    timeline: timeline.slice(0, 60),
    tradeHistory: txRows.map((t) => ({
      id: t.id,
      txHash: t.txHash,
      txType: t.txType,
      tokenSymbol: t.tokenSymbol,
      tokenAmount: Number(t.tokenAmount || 0),
      pricePerTokenUsd: Number(t.pricePerTokenUsd || 0),
      usdValue: Number(t.usdValue || 0),
      isEarlyEntry: Boolean(t.isEarlyEntry),
      isPeakExit: Boolean(t.isPeakExit),
      exchangeTag: t.exchangeTag,
      counterpartyAddress: t.counterpartyAddress,
      explorerTxUrl: t.explorerTxUrl || buildExplorerAddressUrl(t.chain, w.address),
      blockTimestamp: t.blockTimestamp.toISOString(),
      source: t.source,
    })),
    coinProfitSummary: posRows.map((p) => ({
      tokenSymbol: p.tokenSymbol,
      exchange: p.exchange,
      status: p.status,
      firstBuyDate: p.firstAcquiredAt.toISOString(),
      lastActivityDate: p.lastActivityAt.toISOString(),
      avgBuyPriceUsd: Number(p.avgEntryPriceUsd || 0),
      avgSellPriceUsd: Number(p.avgExitPriceUsd || 0),
      currentPriceUsd: Number(p.currentPriceUsd || 0),
      totalBuyUsd: Number(p.totalCostBasisUsd || 0),
      totalSellUsd: Number(p.totalProceedsUsd || 0),
      realizedPnlUsd: Number(p.realizedPnlUsd || 0),
      unrealizedPnlUsd: Number(p.unrealizedPnlUsd || 0),
      totalPnlUsd: Number(p.estimatedTotalPnlUsd || 0),
      roiPct: Number(p.roiPct || 0),
      holdingHours: Number(p.holdingDurationHours || 0),
      buyCount: p.buyCount,
      sellCount: p.sellCount,
      wasEarlyEntry: Boolean(p.wasEarlyEntry),
      dataStatus: p.dataStatus,
    })),
    sourcesUsed: [
      'CoinMarketCap Market Listing Feed (Binance & Bybit spot cross-filtered)',
      'DexScreener & GeckoTerminal On-Chain DEX Pool Swap Telemetry',
      'Qubrix Deterministic FIFO Accounting & Weighted Reputation Engine',
    ],
    limitations: [
      'Public DEX telemetry provides sampled on-chain swaps; centralized exchange custody balances and internal order-book fills are not visible.',
      'Connected wallets indicate transaction-linked or behaviourally associated addresses, NOT confirmed common ownership or identity.',
      'Deposits sent to exchange-labeled addresses do not confirm a sale occurred.',
      'Historical accumulation does not guarantee future token performance. Informational analytics only — not financial advice.',
    ],
    generatedAt: new Date().toISOString(),
  };
}

export async function getPaginatedWalletTransactions(params: {
  address: string;
  chain?: string;
  page?: number;
  pageSize?: number;
  token?: string;
  txType?: string;
  search?: string;
}): Promise<PaginatedWalletTransactionsResponse> {
  const cleanAddr = String(params.address || '').trim();
  const page = Math.max(1, Math.round(Number(params.page || 1)));
  const pageSize = Math.max(5, Math.min(100, Math.round(Number(params.pageSize || 20))));

  const filters = [ilike(walletTransactions.walletAddress, cleanAddr)];
  if (params.chain) filters.push(ilike(walletTransactions.chain, params.chain));
  if (params.token) filters.push(ilike(walletTransactions.tokenSymbol, params.token.trim()));
  if (params.txType && params.txType !== 'all') {
    filters.push(eq(walletTransactions.txType, params.txType.trim().toLowerCase()));
  }
  if (params.search && params.search.trim()) {
    const pattern = `%${params.search.trim()}%`;
    filters.push(
      or(
        ilike(walletTransactions.txHash, pattern),
        ilike(walletTransactions.tokenSymbol, pattern),
        ilike(walletTransactions.exchangeTag, pattern)
      )!
    );
  }

  const whereExpr = and(...filters);
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(walletTransactions)
    .where(whereExpr);

  const total = Number(count || 0);
  const rows = await db
    .select()
    .from(walletTransactions)
    .where(whereExpr)
    .orderBy(desc(walletTransactions.blockTimestamp))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    walletAddress: cleanAddr,
    chain: params.chain || rows[0]?.chain || 'all',
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    items: rows.map((t) => ({
      id: t.id,
      txHash: t.txHash,
      chain: t.chain,
      tokenSymbol: t.tokenSymbol,
      txType: t.txType,
      tokenAmount: Number(t.tokenAmount || 0),
      usdValue: Number(t.usdValue || 0),
      pricePerTokenUsd: Number(t.pricePerTokenUsd || 0),
      isEarlyEntry: Boolean(t.isEarlyEntry),
      isPeakExit: Boolean(t.isPeakExit),
      exchangeTag: t.exchangeTag,
      counterpartyAddress: t.counterpartyAddress,
      explorerTxUrl: t.explorerTxUrl || buildExplorerAddressUrl(t.chain, t.walletAddress),
      blockTimestamp: t.blockTimestamp.toISOString(),
      source: t.source,
    })),
  };
}

export async function setWalletMonitoringStatus(
  address: string,
  isMonitored: boolean,
  chain?: string
): Promise<{ ok: boolean; address: string; isMonitored: boolean } | null> {
  const whereClause = chain
    ? and(ilike(trackedWallets.address, address.trim()), ilike(trackedWallets.chain, chain))
    : ilike(trackedWallets.address, address.trim());
  const updated = await db
    .update(trackedWallets)
    .set({ isMonitored, updatedAt: new Date() })
    .where(whereClause)
    .returning({ address: trackedWallets.address, isMonitored: trackedWallets.isMonitored });
  if (updated.length === 0) return null;
  return { ok: true, address: updated[0].address, isMonitored: updated[0].isMonitored };
}

function mapGraphEdge(e: typeof walletRelationshipGraph.$inferSelect): WalletGraphEdgeDto {
  return {
    id: `edge-${e.id}`,
    sourceWallet: e.sourceWallet,
    targetWallet: e.targetWallet,
    chain: e.chain,
    tokenSymbol: e.tokenSymbol,
    edgeType: e.edgeType,
    interactionCount: e.interactionCount,
    totalUsdMoved: Number(e.totalUsdMoved || 0),
    confidenceScore: Number(e.confidenceScore || 50),
    confidenceLabel: e.confidenceLabel,
    evidenceNote: e.evidenceNote,
    firstSeenAt: e.firstSeenAt.toISOString(),
    lastSeenAt: e.lastSeenAt.toISOString(),
  };
}

function mapMonitoringEvent(e: typeof walletMonitoringEvents.$inferSelect): WalletMonitoringEventDto {
  return {
    id: e.id,
    eventKey: e.eventKey,
    eventType: e.eventType,
    severity: e.severity,
    chain: e.chain,
    walletAddress: e.walletAddress,
    walletCategory: e.walletCategory,
    tokenSymbol: e.tokenSymbol,
    exchangeTag: e.exchangeTag,
    counterpartyAddress: e.counterpartyAddress,
    amountTokens: Number(e.amountTokens || 0),
    usdValue: Number(e.usdValue || 0),
    intelligenceScore: Number(e.intelligenceScore || 0),
    confidenceLevel: e.confidenceLevel,
    title: e.title,
    summary: e.summary,
    interpretationNote: e.interpretationNote,
    txHash: e.txHash,
    explorerUrl: e.explorerUrl,
    detectedAt: e.detectedAt.toISOString(),
  };
}

export async function getWalletRelationshipGraph(params: {
  centerWallet?: string;
  chain?: string;
  token?: string;
  edgeType?: string;
  minUsd?: number;
  limit?: number;
}): Promise<WalletRelationshipGraphResponse> {
  const filters = [];
  if (params.chain && params.chain !== 'all') filters.push(ilike(walletRelationshipGraph.chain, params.chain));
  if (params.token && params.token.trim()) filters.push(ilike(walletRelationshipGraph.tokenSymbol, params.token.trim()));
  if (params.edgeType && params.edgeType !== 'all') filters.push(eq(walletRelationshipGraph.edgeType, params.edgeType));
  if (params.minUsd && Number(params.minUsd) > 0) {
    filters.push(gte(walletRelationshipGraph.totalUsdMoved, Number(params.minUsd)));
  }
  if (params.centerWallet && params.centerWallet.trim()) {
    const cw = params.centerWallet.trim();
    filters.push(or(ilike(walletRelationshipGraph.sourceWallet, cw), ilike(walletRelationshipGraph.targetWallet, cw))!);
  }

  const edgesRaw = await db
    .select()
    .from(walletRelationshipGraph)
    .where(filters.length > 0 ? and(...filters) : undefined)
    .orderBy(desc(walletRelationshipGraph.totalUsdMoved))
    .limit(Math.max(10, Math.min(120, Number(params.limit || 60))));

  const wallets = await db.select().from(trackedWallets);
  const walletMap = new Map(wallets.map((w) => [w.address.toLowerCase(), w]));

  const degreeMap = new Map<string, number>();
  for (const e of edgesRaw) {
    const s = e.sourceWallet.toLowerCase();
    const t = e.targetWallet.toLowerCase();
    degreeMap.set(s, (degreeMap.get(s) || 0) + 1);
    degreeMap.set(t, (degreeMap.get(t) || 0) + 1);
  }

  const centerLower = (params.centerWallet || '').trim().toLowerCase();
  const nodeMap = new Map<string, WalletGraphNodeDto>();
  const ensureNode = (addr: string, chain: string) => {
    const k = addr.toLowerCase();
    if (nodeMap.has(k)) return;
    const w = walletMap.get(k);
    const val = Number(w?.estimatedPortfolioUsd || 0);
    const ageMs = w ? Date.now() - w.firstSeenAt.getTime() : Number.POSITIVE_INFINITY;
    let nodeType: WalletGraphNodeDto['nodeType'] = 'related';
    if (centerLower && k === centerLower) nodeType = 'main';
    else if (w?.isExchangeWallet || /binance|bybit|okx|coinbase|exchange/i.test(addr)) nodeType = 'exchange';
    else if (!w) nodeType = 'unknown';
    else if (val >= 50_000) nodeType = 'high_value';
    else if (ageMs <= 3 * 86_400_000) nodeType = 'new';

    nodeMap.set(k, {
      id: k,
      address: addr,
      chain: w?.chain || chain,
      nodeType,
      label: w?.primaryCategory || (nodeType === 'exchange' ? 'Exchange-Labeled' : 'Linked Address'),
      intelligenceScore: Number(w?.intelligenceScore || 0),
      estimatedValueUsd: val,
      confidenceLevel: (w?.confidenceLevel || 'Low') as ConfidenceLevel,
      degree: degreeMap.get(k) || 1,
      isMonitored: Boolean(w?.isMonitored),
      explorerUrl: w?.explorerUrl || buildExplorerAddressUrl(w?.chain || chain, addr),
    });
  };

  for (const e of edgesRaw) {
    ensureNode(e.sourceWallet, e.chain);
    ensureNode(e.targetWallet, e.chain);
  }

  return {
    centerWallet: params.centerWallet || null,
    nodes: Array.from(nodeMap.values()),
    edges: edgesRaw.map(mapGraphEdge),
    summary: {
      totalNodes: nodeMap.size,
      totalEdges: edgesRaw.length,
      directTransfers: edgesRaw.filter((e) => e.edgeType === 'direct_transfer').length,
      coAccumulations: edgesRaw.filter((e) => e.edgeType === 'co_accumulation').length,
      exchangeLinks: edgesRaw.filter((e) => e.edgeType === 'common_exchange_dest').length,
    },
    disclaimer:
      'Nodes represent transaction-linked or behaviourally associated addresses observed on-chain. Links do NOT confirm common ownership, identity, or future intent.',
  };
}

export async function getMonitoringEvents(params: {
  eventType?: string;
  chain?: string;
  walletAddress?: string;
  minUsd?: number;
  limit?: number;
}): Promise<WalletMonitoringEventDto[]> {
  const filters = [];
  if (params.eventType && params.eventType !== 'all') {
    filters.push(eq(walletMonitoringEvents.eventType, params.eventType));
  }
  if (params.chain && params.chain !== 'all') {
    filters.push(ilike(walletMonitoringEvents.chain, params.chain));
  }
  if (params.walletAddress && params.walletAddress.trim()) {
    filters.push(ilike(walletMonitoringEvents.walletAddress, params.walletAddress.trim()));
  }
  if (params.minUsd && Number(params.minUsd) > 0) {
    filters.push(gte(walletMonitoringEvents.usdValue, Number(params.minUsd)));
  }

  const rows = await db
    .select()
    .from(walletMonitoringEvents)
    .where(filters.length > 0 ? and(...filters) : undefined)
    .orderBy(desc(walletMonitoringEvents.detectedAt))
    .limit(Math.max(10, Math.min(200, Number(params.limit || 80))));

  return rows.map(mapMonitoringEvent);
}

export async function evaluateAndDispatchMonitoringEvents() {
  const rebuild = await rebuildSmartWalletIntelligence();
  const latest = await getMonitoringEvents({ limit: 35 });
  const dispatch = await dispatchEventsToUserNotifications(latest);
  return {
    ...rebuild,
    notificationsDispatched: dispatch,
  };
}

export async function createResearchReport(params: {
  userId: number | null;
  reportType: ResearchReportType;
  walletAddress?: string;
  chain?: string;
  dateFrom?: string;
  dateTo?: string;
  format?: string;
}): Promise<WalletResearchReportDto> {
  const now = new Date();
  const reportType = params.reportType || 'smart_money_performance';
  const format = ['pdf', 'xlsx', 'docx', 'csv', 'json'].includes(String(params.format || 'pdf'))
    ? String(params.format || 'pdf')
    : 'pdf';

  let title = `Qubrix Research Report — ${reportType.replace(/_/g, ' ').toUpperCase()}`;
  let coverageStatus = 'PARTIAL';
  let summary: Record<string, unknown> = {};
  let payload: Record<string, unknown> = {};

  if (reportType === 'individual_wallet' && params.walletAddress) {
    const profile = await getFullWalletProfile(params.walletAddress, params.chain);
    if (!profile) throw new Error('Wallet address not found in database.');
    title = `Wallet Intelligence Dossier — ${profile.wallet.address.slice(0, 8)}…${profile.wallet.address.slice(-6)}`;
    coverageStatus = profile.wallet.dataCompleteness;
    summary = {
      wallet: profile.wallet.address,
      chain: profile.wallet.chain,
      classification: profile.wallet.primaryClassification,
      intelligenceScore: profile.wallet.intelligenceScore,
      confidence: profile.wallet.confidenceLevel,
      realizedPnlUsd: profile.wallet.realizedPnlUsd,
      unrealizedPnlUsd: profile.wallet.unrealizedPnlUsd,
      positionsCount: profile.positions.length,
    };
    payload = profile as unknown as Record<string, unknown>;
  } else if (reportType === 'relationship_analysis') {
    const graph = await getWalletRelationshipGraph({
      centerWallet: params.walletAddress,
      chain: params.chain,
      limit: 100,
    });
    title = 'Wallet Relationship & Link Graph Report';
    coverageStatus = graph.edges.length > 0 ? 'PARTIAL' : 'INSUFFICIENT DATA';
    summary = graph.summary;
    payload = graph as unknown as Record<string, unknown>;
  } else if (reportType === 'exchange_flow') {
    const events = await getMonitoringEvents({ limit: 120 });
    const flowEvents = events.filter(
      (e) => e.eventType === 'EXCHANGE_DEPOSIT' || e.eventType === 'EXCHANGE_WITHDRAWAL' || e.eventType === 'LARGE_TRANSFER'
    );
    title = 'Exchange Flow & Large Wallet Transfer Report';
    coverageStatus = flowEvents.length > 0 ? 'PARTIAL' : 'INSUFFICIENT DATA';
    summary = {
      totalEvents: flowEvents.length,
      deposits: flowEvents.filter((e) => e.eventType === 'EXCHANGE_DEPOSIT').length,
      withdrawals: flowEvents.filter((e) => e.eventType === 'EXCHANGE_WITHDRAWAL').length,
      totalUsdObserved: flowEvents.reduce((s, e) => s + e.usdValue, 0),
    };
    payload = { events: flowEvents };
  } else {
    const hunter = await getProfitableWalletHunter({
      windowDays: 30,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
    });
    const radar = await db
      .select()
      .from(tokenAccumulationSignals)
      .orderBy(desc(tokenAccumulationSignals.candidateScore))
      .limit(30);
    const reports = await db
      .select()
      .from(dailyIntelligenceReports)
      .orderBy(desc(dailyIntelligenceReports.createdAt))
      .limit(10);
    const snaps = await db.select().from(topGainerSnapshots).orderBy(desc(topGainerSnapshots.capturedAt)).limit(30);
    title = `Qubrix ${reportType.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase())}`;
    coverageStatus = hunter.wallets.length >= 10 ? 'PARTIAL' : 'LIMITED';
    summary = {
      walletsEvaluated: hunter.stats.totalCandidates,
      highConfidence: hunter.stats.highConfidenceCount,
      avgScore: Math.round(hunter.stats.avgIntelligenceScore * 10) / 10,
      totalRealizedPnlUsd: hunter.stats.totalRealizedPnlUsd,
      totalUnrealizedPnlUsd: hunter.stats.totalUnrealizedPnlUsd,
      radarSignals: radar.length,
      gainerSnapshots: snaps.length,
    };
    payload = {
      hunter: hunter.wallets.slice(0, 60),
      repeatBuyerMatrix: hunter.repeatBuyerMatrix,
      radar,
      dailyReports: reports,
    };
  }

  const [created] = await db
    .insert(walletResearchReports)
    .values({
      userId: params.userId,
      reportType,
      title,
      walletAddress: params.walletAddress || null,
      chain: params.chain || null,
      dateFrom: params.dateFrom || new Date(now.getTime() - 30 * 86_400_000).toISOString().slice(0, 10),
      dateTo: params.dateTo || now.toISOString().slice(0, 10),
      format,
      coverageStatus,
      summaryJson: summary,
      payloadJson: payload,
    })
    .returning();

  return {
    id: created.id,
    reportType: created.reportType,
    title: created.title,
    walletAddress: created.walletAddress,
    chain: created.chain,
    dateFrom: created.dateFrom,
    dateTo: created.dateTo,
    format: created.format,
    coverageStatus: created.coverageStatus,
    summary: created.summaryJson,
    payload: created.payloadJson,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function listResearchReports(limit = 40): Promise<WalletResearchReportDto[]> {
  const rows = await db
    .select()
    .from(walletResearchReports)
    .orderBy(desc(walletResearchReports.createdAt))
    .limit(Math.max(5, Math.min(100, limit)));
  return rows.map((r) => ({
    id: r.id,
    reportType: r.reportType,
    title: r.title,
    walletAddress: r.walletAddress,
    chain: r.chain,
    dateFrom: r.dateFrom,
    dateTo: r.dateTo,
    format: r.format,
    coverageStatus: r.coverageStatus,
    summary: r.summaryJson,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function getResearchReportById(id: number): Promise<WalletResearchReportDto | null> {
  const [r] = await db
    .select()
    .from(walletResearchReports)
    .where(eq(walletResearchReports.id, id))
    .limit(1);
  if (!r) return null;
  return {
    id: r.id,
    reportType: r.reportType,
    title: r.title,
    walletAddress: r.walletAddress,
    chain: r.chain,
    dateFrom: r.dateFrom,
    dateTo: r.dateTo,
    format: r.format,
    coverageStatus: r.coverageStatus,
    summary: r.summaryJson,
    payload: r.payloadJson,
    createdAt: r.createdAt.toISOString(),
  };
}

/**
 * Deterministic multi-factor Next Higher Gainer prediction model strictly over
 * persisted CoinMarketCap coins cross-filtered to Binance and/or Bybit spot markets.
 */
export async function getNextHigherGainerPredictions(params: {
  exchange?: string;
  horizon?: string;
  minScore?: number;
}): Promise<NextHigherGainersResponse> {
  const exFilter = String(params.exchange || 'all').toLowerCase();
  const rawHorizon = String(params.horizon || '7d').toLowerCase();
  const horizon: '1d' | '3d' | '7d' =
    rawHorizon === '1d' || rawHorizon === '3d' ? rawHorizon : '7d';
  const minScore = Number(params.minScore || 0);

  const [tokens, signals, discoveries] = await Promise.all([
    db.select().from(tokenRegistry),
    db.select().from(tokenAccumulationSignals),
    db.select().from(walletDiscoveries),
  ]);

  const sigBySym = new Map<string, (typeof signals)[number]>();
  for (const s of signals) {
    sigBySym.set(s.tokenSymbol.toUpperCase(), s);
  }

  const earlyBySym = new Map<string, { early: number; repeatWallets: Set<string> }>();
  for (const d of discoveries) {
    const sym = d.tokenSymbol.toUpperCase();
    if (!earlyBySym.has(sym)) earlyBySym.set(sym, { early: 0, repeatWallets: new Set() });
    const entry = earlyBySym.get(sym)!;
    if (d.wasEarlyBuyer) entry.early += 1;
    entry.repeatWallets.add(d.walletAddress.toLowerCase());
  }

  const rows: NextHigherGainerPredictionItem[] = [];

  for (const t of tokens) {
    const isBin = Boolean(t.isBinanceListed);
    const isByb = Boolean(t.isBybitListed);
    if (!isBin && !isByb) continue;
    const ex = isBin && isByb ? 'both' : isBin ? 'binance' : 'bybit';
    if (exFilter === 'binance' && !isBin) continue;
    if (exFilter === 'bybit' && !isByb) continue;
    if (exFilter === 'both' && !(isBin && isByb)) continue;

    const sym = t.symbol.toUpperCase();
    const sig = sigBySym.get(sym);
    const discMeta = earlyBySym.get(sym);

    const price = Number(t.priceUsd || 0);
    const change24h = Number(t.change24hPct || 0);
    const volume24h = Number(t.volume24hUsd || 0);
    const liquidity = Number(t.liquidityUsd || 0);
    const trackedCount = Number(sig?.trackedWalletsHolding || 0);
    const smartCount = Number(sig?.smartWalletsCount || 0);
    const whaleCount = Number(sig?.whaleWalletsCount || 0);
    const repeatCount = Math.max(Number(sig?.repeatBuyersCount || 0), discMeta ? Math.max(0, discMeta.repeatWallets.size - 1) : 0);
    const earlyCount = discMeta?.early || 0;
    const netFlow24h = Number(sig?.netFlow24hUsd || 0);
    const trend = sig?.accumulationTrend || 'Monitoring';
    const status = sig?.intelligenceStatus || 'Monitoring';

    // Multi-factor conviction score (0–100) from real accumulation, liquidity & momentum
    const flowNorm = liquidity > 0 ? Math.min(25, Math.max(0, (netFlow24h / Math.max(liquidity * 0.08, 25_000)) * 20)) : netFlow24h > 0 ? 12 : 0;
    const walletFactor = Math.min(26, smartCount * 5 + whaleCount * 6 + trackedCount * 1.5);
    const repeatFactor = Math.min(16, repeatCount * 4 + earlyCount * 2.5);
    const trendBonus =
      trend === 'Strong increase' ? 14 : trend === 'Increasing' ? 9 : trend === 'Stable' ? 4 : -4;
    const volLiqRatio = liquidity > 0 ? volume24h / liquidity : volume24h > 5_000_000 ? 1.5 : 0.4;
    const activityFactor = Math.min(12, Math.max(0, volLiqRatio * 3.5));
    const momentumFactor =
      change24h > 2 && change24h < 28 ? 7 : change24h >= 28 ? 3 : change24h < -10 ? -4 : 2;
    const baseSignalScore = Number(sig?.candidateScore || 0);

    const rawConviction =
      baseSignalScore > 0
        ? baseSignalScore * 0.42 + (walletFactor + repeatFactor + flowNorm + trendBonus + activityFactor + momentumFactor) * 0.72
        : walletFactor + repeatFactor + flowNorm + trendBonus + activityFactor + momentumFactor + 18;
    const convictionScore = Math.round(Math.max(12, Math.min(94, rawConviction)) * 10) / 10;
    if (convictionScore < minScore) continue;

    // Bounded upside range estimates scaled by conviction, momentum & liquidity depth
    const depthDampener = liquidity >= 5_000_000 ? 0.72 : liquidity >= 1_000_000 ? 0.88 : liquidity >= 250_000 ? 1.05 : 1.18;
    const momentumScale = Math.min(1.4, Math.max(0.75, 1 + Math.max(0, change24h) / 65));
    const base1dMid = Math.max(2.0, ((convictionScore - 15) / 80) * 10.5 * depthDampener * momentumScale);

    const projectedUpside1dLowPct = Math.round(Math.max(0.8, base1dMid * 0.55) * 10) / 10;
    const projectedUpside1dHighPct = Math.round(Math.min(35, base1dMid * 1.45) * 10) / 10;
    const projectedUpside3dLowPct = Math.round(Math.max(1.5, base1dMid * 1.15) * 10) / 10;
    const projectedUpside3dHighPct = Math.round(Math.min(62, base1dMid * 2.55) * 10) / 10;
    const projectedUpside7dLowPct = Math.round(Math.max(2.5, base1dMid * 1.65) * 10) / 10;
    const projectedUpside7dHighPct = Math.round(Math.min(95, base1dMid * 3.85) * 10) / 10;

    const mid7dPct = (projectedUpside7dLowPct + projectedUpside7dHighPct) / 2;
    const projectedPrice7dMidUsd = price > 0 ? price * (1 + mid7dPct / 100) : 0;

    let riskLevel: NextHigherGainerPredictionItem['riskLevel'] = 'Moderate';
    if (liquidity > 0 && liquidity < 250_000) riskLevel = 'High';
    else if (change24h >= 30 || trend === 'Distributing') riskLevel = 'High';
    else if (change24h >= 18 || (liquidity > 0 && liquidity < 1_000_000)) riskLevel = 'Elevated';
    else if (convictionScore >= 72 && liquidity >= 2_500_000 && trend !== 'Distributing') riskLevel = 'Low';

    const keyDrivers: string[] = [];
    if (smartCount > 0 || whaleCount > 0) {
      keyDrivers.push(`${smartCount} smart wallet(s) and ${whaleCount} whale(s) tracked holding`);
    }
    if (netFlow24h > 0) {
      keyDrivers.push(`Positive net accumulation flow (~$${Math.round(netFlow24h).toLocaleString()})`);
    }
    if (repeatCount > 0) {
      keyDrivers.push(`${repeatCount} repeat buyer wallet(s) observed across snapshots`);
    }
    if (trend === 'Strong increase' || trend === 'Increasing') {
      keyDrivers.push(`Accumulation trend: ${trend}`);
    }
    if (ex === 'both') {
      keyDrivers.push('Dual spot liquidity on both Binance & Bybit');
    }
    if (keyDrivers.length === 0) {
      keyDrivers.push(`Active CoinMarketCap listing on ${ex.toUpperCase()} spot market`);
    }

    const riskNotes: string[] = [];
    if (change24h >= 20) riskNotes.push('Extended 24h move raises short-term pullback risk.');
    if (liquidity > 0 && liquidity < 500_000) riskNotes.push('Thinner DEX liquidity can amplify slippage and reversals.');
    if (trend === 'Distributing') riskNotes.push('Recent distribution trend conflicts with bullish momentum.');
    if (riskNotes.length === 0) riskNotes.push('Crypto volatility can invalidate accumulation-based setups quickly.');

    rows.push({
      tokenSymbol: sym,
      tokenName: t.name,
      chain: t.chain,
      exchange: ex,
      contractAddress: t.contractAddress,
      currentPriceUsd: price,
      change24hPct: change24h,
      volume24hUsd: volume24h,
      liquidityUsd: liquidity,
      trackedWalletsHolding: trackedCount,
      smartWalletsCount: smartCount,
      whaleWalletsCount: whaleCount,
      earlyBuyersCount: earlyCount,
      repeatBuyersCount: repeatCount,
      netFlow24hUsd: netFlow24h,
      accumulationTrend: trend,
      intelligenceStatus: status,
      convictionScore,
      riskLevel,
      projectedUpside1dLowPct,
      projectedUpside1dHighPct,
      projectedUpside3dLowPct,
      projectedUpside3dHighPct,
      projectedUpside7dLowPct,
      projectedUpside7dHighPct,
      projectedPrice7dMidUsd,
      keyDrivers: keyDrivers.slice(0, 4),
      riskNotes: riskNotes.slice(0, 2),
      updatedAt: (sig?.updatedAt || t.lastSyncedAt || t.createdAt).toISOString(),
    });
  }

  rows.sort((a, b) => {
    const aRange =
      horizon === '1d'
        ? a.projectedUpside1dHighPct
        : horizon === '3d'
        ? a.projectedUpside3dHighPct
        : a.projectedUpside7dHighPct;
    const bRange =
      horizon === '1d'
        ? b.projectedUpside1dHighPct
        : horizon === '3d'
        ? b.projectedUpside3dHighPct
        : b.projectedUpside7dHighPct;
    return b.convictionScore - a.convictionScore || bRange - aRange;
  });

  return {
    horizon,
    exchangeFilter: exFilter,
    generatedAt: new Date().toISOString(),
    totalEvaluated: rows.length,
    highConvictionCount: rows.filter((r) => r.convictionScore >= 70).length,
    strongAccumulationCount: rows.filter(
      (r) => r.accumulationTrend === 'Strong increase' || r.accumulationTrend === 'Increasing'
    ).length,
    predictions: rows.slice(0, 40),
    methodologyNote:
      'Model combines multi-wallet smart/whale accumulation counts, repeat buyer overlap, liquidity-normalized net flow, DEX volume-to-liquidity ratio, and bounded 24h momentum across CoinMarketCap coins listed on Binance and/or Bybit.',
    disclaimer:
      'Quantitative model estimates only — NOT guaranteed future returns or financial advice. Always apply independent risk management.',
  };
}

