import { eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { notifications, paperTrades } from '../../src/db/schema.ts';
import { Candle } from '../../src/types/quant.ts';
import { dispatchAlertToExternalChannels } from './deliveryChannelsService.ts';
import { sendWebPushToUser } from './webPushService.ts';
import { evaluatePpoDynamicExitPolicy } from '../quant/nextGenMlSuite.ts';

export function parseAlphaTradeHints(
  pair: string,
  notes?: string | null
): { isAlpha: boolean; venue?: string; pairSymbol?: string } {
  const pairStr = String(pair || '');
  const notesStr = String(notes || '');
  const bracketMatch = pairStr.match(/\[([A-Z0-9_]+)\]/i);
  const pairSymbol = bracketMatch ? bracketMatch[1].toUpperCase() : undefined;
  const venue = /bybit\s*alpha/i.test(pairStr) || /bybit\s*alpha/i.test(notesStr)
    ? 'Bybit Alpha'
    : /binance\s*alpha/i.test(pairStr) || /binance\s*alpha/i.test(notesStr) || Boolean(pairSymbol && pairSymbol.startsWith('ALPHA_'))
      ? 'Binance Alpha'
      : undefined;
  const isAlpha = Boolean(
    venue ||
      (pairSymbol && pairSymbol.startsWith('ALPHA_')) ||
      /alpha/i.test(notesStr) ||
      /alpha/i.test(pairStr)
  );
  return { isAlpha, venue, pairSymbol };
}

export function resolvePaperTradeLiveSpot(params: {
  symbol: string;
  assetClass: string;
  pair: string;
  notes?: string | null;
  entryPrice: number;
  cryptoSpotMap: Map<string, number>;
  stockSpotMap: Map<string, number>;
  alphaSpotMap?: Map<string, number>;
}): number | undefined {
  const { symbol, assetClass, pair, notes, entryPrice, cryptoSpotMap, stockSpotMap, alphaSpotMap } = params;
  const symUpper = symbol.toUpperCase();
  const hints = parseAlphaTradeHints(pair, notes);

  const matchesEntryScale = (px: number | undefined): px is number =>
    typeof px === 'number' &&
    Number.isFinite(px) &&
    px > 0 &&
    entryPrice > 0 &&
    px / entryPrice >= 0.15 &&
    px / entryPrice <= 6.5;

  if (assetClass === 'stock') {
    const stockPx = stockSpotMap.get(symbol) ?? stockSpotMap.get(symUpper);
    return matchesEntryScale(stockPx) ? stockPx : undefined;
  }

  const alphaCandidates: Array<number | undefined> = [];
  if (alphaSpotMap) {
    if (hints.pairSymbol) alphaCandidates.push(alphaSpotMap.get(`PAIR:${hints.pairSymbol}`));
    if (hints.venue) alphaCandidates.push(alphaSpotMap.get(`${hints.venue.toUpperCase()}:${symUpper}`));
    alphaCandidates.push(alphaSpotMap.get(symbol), alphaSpotMap.get(symUpper));
  }
  const alphaPx = alphaCandidates.find(matchesEntryScale);
  const cryptoPx = cryptoSpotMap.get(symbol) ?? cryptoSpotMap.get(symUpper);

  if (hints.isAlpha) {
    if (matchesEntryScale(alphaPx)) return alphaPx;
    if (matchesEntryScale(cryptoPx)) return cryptoPx;
    return undefined;
  }

  if (matchesEntryScale(cryptoPx)) return cryptoPx;
  if (matchesEntryScale(alphaPx)) return alphaPx;
  return undefined;
}

export function computeRealizedRMultiple(params: {
  side: 'long' | 'short';
  entryPrice: number;
  exitPrice: number;
  initialStopLoss: number | null | undefined;
}): number | null {
  const sl = params.initialStopLoss;
  if (!sl || !Number.isFinite(sl) || sl <= 0) return null;
  const riskDist =
    params.side === 'long' ? params.entryPrice - sl : sl - params.entryPrice;
  if (riskDist <= 1e-12) return null;
  const rewardDist =
    params.side === 'long'
      ? params.exitPrice - params.entryPrice
      : params.entryPrice - params.exitPrice;
  return Number((rewardDist / riskDist).toFixed(2));
}

export function formatPaperPrice(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '$0.00';
  const abs = Math.abs(price);
  if (abs >= 1000) {
    return `$${price.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 0 })}`;
  }
  if (abs >= 1) {
    return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  }
  if (abs >= 0.01) {
    return `$${price.toFixed(4)}`;
  }
  if (abs >= 0.0001) {
    return `$${price.toFixed(6)}`;
  }
  const leadingZeros = Math.max(0, Math.floor(-Math.log10(abs)));
  const decimals = Math.min(10, Math.max(6, leadingZeros + 4));
  return `$${price.toFixed(decimals).replace(/0+$/, '')}`;
}

export function evaluatePaperTradeTick(params: {
  side: 'long' | 'short';
  spotPrice: number;
  entryPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  takeProfit2: number | null;
  trailingBreakeven: boolean;
  partialClosedPct: number;
}): {
  action: 'none' | 'partial_tp1' | 'close_sl' | 'close_tp1' | 'close_tp2';
  triggerPrice: number;
  moveStopToBreakeven: boolean;
  blendTp1OnClose: boolean;
} {
  const { side, spotPrice, entryPrice, stopLoss, takeProfit, takeProfit2, trailingBreakeven, partialClosedPct } = params;
  if (!Number.isFinite(spotPrice) || spotPrice <= 0) {
    return { action: 'none', triggerPrice: 0, moveStopToBreakeven: false, blendTp1OnClose: false };
  }

  // 1. Stop Loss Hit check
  if (stopLoss && stopLoss > 0) {
    const slHit = side === 'long' ? spotPrice <= stopLoss : spotPrice >= stopLoss;
    if (slHit) {
      return {
        action: 'close_sl',
        triggerPrice: stopLoss,
        moveStopToBreakeven: false,
        blendTp1OnClose: partialClosedPct >= 50,
      };
    }
  }

  const hasValidTp1 = Boolean(takeProfit && Number.isFinite(takeProfit) && takeProfit > 0);
  const hasValidTp2 = Boolean(
    takeProfit2 &&
      Number.isFinite(takeProfit2) &&
      takeProfit2 > 0 &&
      (!hasValidTp1 || (side === 'long' ? takeProfit2 > takeProfit! : takeProfit2 < takeProfit!))
  );

  // 2. TP2 Stretch Target Hit check
  if (hasValidTp2 && takeProfit2) {
    const tp2Hit = side === 'long' ? spotPrice >= takeProfit2 : spotPrice <= takeProfit2;
    if (tp2Hit) {
      return {
        action: 'close_tp2',
        triggerPrice: takeProfit2,
        moveStopToBreakeven: false,
        // If TP1 scale-out had not executed before price surged past TP2, blend 50% TP1 + 50% TP2 fill cleanly
        blendTp1OnClose: hasValidTp1,
      };
    }
  }

  // 3. TP1 Primary Target Hit check
  if (hasValidTp1 && takeProfit) {
    const tp1Hit = side === 'long' ? spotPrice >= takeProfit : spotPrice <= takeProfit;
    if (tp1Hit) {
      if (hasValidTp2 && partialClosedPct < 50) {
        return {
          action: 'partial_tp1',
          triggerPrice: takeProfit,
          moveStopToBreakeven: Boolean(trailingBreakeven || entryPrice > 0),
          blendTp1OnClose: false,
        };
      }
      if (!hasValidTp2) {
        return { action: 'close_tp1', triggerPrice: takeProfit, moveStopToBreakeven: false, blendTp1OnClose: false };
      }
    }
  }

  return { action: 'none', triggerPrice: 0, moveStopToBreakeven: false, blendTp1OnClose: false };
}

export function evaluatePpoTrailingAdjustment(params: {
  side: 'long' | 'short';
  entryPrice: number;
  spotPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  vpinToxicityPct?: number;
  hmmBreakoutProb?: number;
}) {
  return evaluatePpoDynamicExitPolicy({
    side: params.side,
    entryPrice: params.entryPrice,
    currentPrice: params.spotPrice,
    stopLoss: params.stopLoss,
    takeProfit1: params.takeProfit,
    vpinToxicityPct: params.vpinToxicityPct,
    hmmBreakoutProb: params.hmmBreakoutProb,
  });
}

export function evaluatePaperTradeWithBars(params: {
  side: 'long' | 'short';
  entryPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  takeProfit2: number | null;
  trailingBreakeven: boolean;
  partialClosedPct: number;
  bars: Candle[];
  liveSpot?: number | null;
}): {
  action: 'none' | 'partial_tp1' | 'close_sl' | 'close_tp1' | 'close_tp2';
  triggerPrice: number;
  moveStopToBreakeven: boolean;
  blendTp1OnClose: boolean;
} {
  const { side, entryPrice, stopLoss, takeProfit, takeProfit2, trailingBreakeven, partialClosedPct, bars, liveSpot } = params;
  const hasValidTp1 = Boolean(takeProfit && Number.isFinite(takeProfit) && takeProfit > 0);
  const hasValidTp2 = Boolean(
    takeProfit2 &&
      Number.isFinite(takeProfit2) &&
      takeProfit2 > 0 &&
      (!hasValidTp1 || (side === 'long' ? takeProfit2 > takeProfit! : takeProfit2 < takeProfit!))
  );

  let activeSl = stopLoss;
  let activePartial = partialClosedPct;
  let scaledTp1InBars = false;

  const sortedBars = [...bars].sort((a, b) => a.timestamp - b.timestamp);
  for (const bar of sortedBars) {
    if (!Number.isFinite(bar.high) || !Number.isFinite(bar.low) || bar.high <= 0 || bar.low <= 0) continue;

    // Conservative intrabar check: verify Stop Loss before new TP progression
    if (activeSl && activeSl > 0) {
      const slHit = side === 'long' ? bar.low <= activeSl : bar.high >= activeSl;
      if (slHit) {
        return {
          action: 'close_sl',
          triggerPrice: activeSl,
          moveStopToBreakeven: false,
          blendTp1OnClose: activePartial >= 50 && hasValidTp1,
        };
      }
    }

    if (hasValidTp1 && takeProfit && activePartial < 50) {
      const tp1Hit = side === 'long' ? bar.high >= takeProfit : bar.low <= takeProfit;
      if (tp1Hit) {
        if (!hasValidTp2) {
          return {
            action: 'close_tp1',
            triggerPrice: takeProfit,
            moveStopToBreakeven: false,
            blendTp1OnClose: false,
          };
        }
        activePartial = 50;
        scaledTp1InBars = true;
        if (trailingBreakeven || entryPrice > 0) {
          activeSl = entryPrice;
        }
      }
    }

    if (hasValidTp2 && takeProfit2) {
      const tp2Hit = side === 'long' ? bar.high >= takeProfit2 : bar.low <= takeProfit2;
      if (tp2Hit) {
        return {
          action: 'close_tp2',
          triggerPrice: takeProfit2,
          moveStopToBreakeven: false,
          blendTp1OnClose: hasValidTp1,
        };
      }
    }
  }

  if (liveSpot && Number.isFinite(liveSpot) && liveSpot > 0) {
    const tickRes = evaluatePaperTradeTick({
      side,
      spotPrice: liveSpot,
      entryPrice,
      stopLoss: activeSl,
      takeProfit,
      takeProfit2,
      trailingBreakeven,
      partialClosedPct: activePartial,
    });
    if (tickRes.action !== 'none') {
      return {
        ...tickRes,
        blendTp1OnClose: tickRes.blendTp1OnClose || (activePartial >= 50 && hasValidTp1),
      };
    }
  }

  if (scaledTp1InBars && takeProfit) {
    return {
      action: 'partial_tp1',
      triggerPrice: takeProfit,
      moveStopToBreakeven: Boolean(trailingBreakeven || entryPrice > 0),
      blendTp1OnClose: false,
    };
  }

  return { action: 'none', triggerPrice: 0, moveStopToBreakeven: false, blendTp1OnClose: false };
}

export async function settleOpenPaperTradesAgainstLivePrices(
  cryptoSpotMap: Map<string, number>,
  stockSpotMap: Map<string, number>,
  alphaSpotMap?: Map<string, number>,
  barFetcher?: (trade: typeof paperTrades.$inferSelect) => Promise<Candle[]>
): Promise<{ checked: number; settled: number; partialScaled: number }> {
  const openRows = await db
    .select()
    .from(paperTrades)
    .where(eq(paperTrades.status, 'open'));

  let settled = 0;
  let partialScaled = 0;

  for (const trade of openRows) {
    const liveSpot = resolvePaperTradeLiveSpot({
      symbol: trade.symbol,
      assetClass: trade.assetClass,
      pair: trade.pair,
      notes: trade.notes,
      entryPrice: trade.entryPrice,
      cryptoSpotMap,
      stockSpotMap,
      alphaSpotMap,
    });

    const openedMs = trade.openedAt.getTime();
    let postEntryBars: Candle[] = [];
    if (barFetcher) {
      const rawBars = await barFetcher(trade).catch(() => []);
      postEntryBars = rawBars.filter(
        (b) =>
          b.timestamp >= openedMs - 60_000 &&
          trade.entryPrice > 0 &&
          b.close / trade.entryPrice >= 0.15 &&
          b.close / trade.entryPrice <= 6.5
      );
    }

    if ((!liveSpot || !Number.isFinite(liveSpot) || liveSpot <= 0) && postEntryBars.length === 0) {
      continue;
    }

    const side = trade.side === 'short' ? 'short' : 'long';
    const evalRes =
      postEntryBars.length > 0
        ? evaluatePaperTradeWithBars({
            side,
            entryPrice: trade.entryPrice,
            stopLoss: trade.stopLoss,
            takeProfit: trade.takeProfit,
            takeProfit2: trade.takeProfit2,
            trailingBreakeven: Boolean(trade.trailingBreakeven),
            partialClosedPct: Number(trade.partialClosedPct || 0),
            bars: postEntryBars,
            liveSpot: liveSpot ?? null,
          })
        : evaluatePaperTradeTick({
            side,
            spotPrice: liveSpot!,
            entryPrice: trade.entryPrice,
            stopLoss: trade.stopLoss,
            takeProfit: trade.takeProfit,
            takeProfit2: trade.takeProfit2,
            trailingBreakeven: Boolean(trade.trailingBreakeven),
            partialClosedPct: Number(trade.partialClosedPct || 0),
          });

    if (evalRes.action === 'none') continue;

    if (evalRes.action === 'partial_tp1') {
      const nextStop = evalRes.moveStopToBreakeven ? trade.entryPrice : trade.stopLoss;
      await db
        .update(paperTrades)
        .set({
          partialClosedPct: 50,
          stopLoss: nextStop,
          trailingBreakeven: true,
        })
        .where(eq(paperTrades.id, trade.id));

      partialScaled += 1;
      const msg = `${trade.symbol} ${side.toUpperCase()} hit TP1 (${formatPaperPrice(evalRes.triggerPrice)}). Scaled out 50% and trailed SL to breakeven (${formatPaperPrice(trade.entryPrice)}).`;
      await db.insert(notifications).values({
        userId: trade.userId,
        symbol: trade.symbol,
        title: `Paper Trade TP1 Scale-Out: ${trade.symbol}`,
        message: msg,
        severity: 'bullish',
      });
      sendWebPushToUser(trade.userId, {
        title: `Paper Trade TP1 Scale-Out: ${trade.symbol}`,
        body: msg,
        symbol: trade.symbol,
      }).catch(() => {});
      continue;
    }

    const closeReason =
      evalRes.action === 'close_sl'
        ? 'sl_hit'
        : evalRes.action === 'close_tp2'
        ? 'tp2_hit'
        : 'tp1_hit';
    const exitPrice = evalRes.triggerPrice;
    const priceMovePct =
      side === 'long'
        ? ((exitPrice - trade.entryPrice) / trade.entryPrice) * 100
        : ((trade.entryPrice - exitPrice) / trade.entryPrice) * 100;

    let realizedPnlPct = Number((priceMovePct * trade.leverage).toFixed(2));
    let realizedPnlUsd = Number(((trade.sizeUsd * realizedPnlPct) / 100).toFixed(2));
    let finalPartialPct = Number(trade.partialClosedPct || 0);

    // Blend realized 50% TP1 leg if previously scaled OR if direct TP2 surge swept TP1 along the path
    if ((finalPartialPct >= 50 || evalRes.blendTp1OnClose) && trade.takeProfit) {
      finalPartialPct = Math.max(50, finalPartialPct);
      const tp1MovePct =
        side === 'long'
          ? ((trade.takeProfit - trade.entryPrice) / trade.entryPrice) * 100
          : ((trade.entryPrice - trade.takeProfit) / trade.entryPrice) * 100;
      const blendedMove = (tp1MovePct + priceMovePct) / 2;
      realizedPnlPct = Number((blendedMove * trade.leverage).toFixed(2));
      realizedPnlUsd = Number(((trade.sizeUsd * realizedPnlPct) / 100).toFixed(2));
    }

    const rMult = computeRealizedRMultiple({
      side,
      entryPrice: trade.entryPrice,
      exitPrice,
      initialStopLoss: trade.initialStopLoss ?? trade.stopLoss,
    });

    await db
      .update(paperTrades)
      .set({
        status: 'closed',
        exitPrice,
        partialClosedPct: finalPartialPct,
        realizedPnlUsd,
        realizedPnlPct,
        realizedRMultiple: rMult,
        closeReason,
        closedAt: new Date(),
      })
      .where(eq(paperTrades.id, trade.id));

    settled += 1;
    const title =
      closeReason === 'sl_hit'
        ? `Paper SL Triggered: ${trade.symbol}`
        : `Paper Target Hit (${closeReason === 'tp2_hit' ? 'TP2' : 'TP1'}): ${trade.symbol}`;
    const body = `${trade.symbol} ${side.toUpperCase()} auto-settled (${closeReason.toUpperCase()}) at ${formatPaperPrice(exitPrice)} · Realized PnL: ${
      realizedPnlUsd >= 0 ? '+' : ''
    }$${realizedPnlUsd.toFixed(2)} (${realizedPnlPct >= 0 ? '+' : ''}${realizedPnlPct.toFixed(2)}%)${
      rMult !== null ? ` · ${rMult >= 0 ? '+' : ''}${rMult}R` : ''
    }.`;

    await db.insert(notifications).values({
      userId: trade.userId,
      symbol: trade.symbol,
      title,
      message: body,
      severity: realizedPnlUsd >= 0 ? 'bullish' : 'bearish',
    });
    dispatchAlertToExternalChannels({
      userId: trade.userId,
      symbol: trade.symbol,
      title,
      message: body,
    }).catch(() => {});
    sendWebPushToUser(trade.userId, {
      title,
      body,
      symbol: trade.symbol,
    }).catch(() => {});
  }

  return { checked: openRows.length, settled, partialScaled };
}

