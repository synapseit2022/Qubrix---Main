import { CoinSummaryQuant, ConsensusTradePlan, StockAssetSummary } from '../../src/types/quant.ts';
import { MIN_TRADE_PROFIT_PCT } from '../../src/utils/bullBearClassifier.ts';

export type FlipDirection = 'LONG' | 'SHORT' | 'WAIT';

export function evaluateConsensusFlipTransition(params: {
  currentAction: FlipDirection | null | undefined;
  baselineState: string | null | undefined;
}): {
  triggered: boolean;
  nextBaseline: FlipDirection | null;
  shouldPersistBaseline: boolean;
} {
  const current = params.currentAction ?? null;
  if (!current) {
    return { triggered: false, nextBaseline: null, shouldPersistBaseline: false };
  }

  const rawBase = String(params.baselineState || '').toUpperCase();
  const baseline: FlipDirection | null =
    rawBase === 'LONG' || rawBase === 'SHORT' || rawBase === 'WAIT'
      ? (rawBase as FlipDirection)
      : null;

  // First evaluation initializes the baseline without false-triggering
  if (!baseline) {
    return {
      triggered: false,
      nextBaseline: current,
      shouldPersistBaseline: true,
    };
  }

  // Trigger ONLY on a transition into LONG or SHORT from a different state
  if ((current === 'LONG' || current === 'SHORT') && current !== baseline) {
    return {
      triggered: true,
      nextBaseline: current,
      shouldPersistBaseline: true,
    };
  }

  // If market dropped back to WAIT from LONG/SHORT, update baseline so the next breakout triggers cleanly
  if (current === 'WAIT' && baseline !== 'WAIT') {
    return {
      triggered: false,
      nextBaseline: 'WAIT',
      shouldPersistBaseline: true,
    };
  }

  return {
    triggered: false,
    nextBaseline: baseline,
    shouldPersistBaseline: false,
  };
}

export interface ScreenerPresetFilters {
  assetClass?: 'crypto' | 'stock';
  bias?: 'all' | 'bullish' | 'bearish';
  minScore?: number;
  minRsi?: number;
  maxRsi?: number;
  minRvol?: number;
  consensusOnly?: boolean;
  search?: string;
}

export function matchScreenerPresetAssets(
  filters: ScreenerPresetFilters,
  coins: CoinSummaryQuant[],
  stocks: StockAssetSummary[],
  longOnlyMode = false
): Array<{ symbol: string; assetClass: 'crypto' | 'stock'; price: number; plan?: ConsensusTradePlan | null }> {
  const cls = filters.assetClass === 'stock' ? 'stock' : 'crypto';
  const matches: Array<{ symbol: string; assetClass: 'crypto' | 'stock'; price: number; plan?: ConsensusTradePlan | null }> = [];

  if (cls === 'crypto') {
    for (const c of coins) {
      const score = c.signal.score;
      const effBias = longOnlyMode && c.trend === 'Bearish' ? 'Neutral' : c.trend;
      if (filters.bias === 'bullish' && effBias !== 'Bullish') continue;
      if (filters.bias === 'bearish' && (longOnlyMode || effBias !== 'Bearish')) continue;
      if (typeof filters.minScore === 'number' && Math.abs(score) < filters.minScore) continue;
      if (typeof filters.minRsi === 'number' && (c.rsi14 === null || c.rsi14 < filters.minRsi)) continue;
      if (typeof filters.maxRsi === 'number' && (c.rsi14 === null || c.rsi14 > filters.maxRsi)) continue;
      if (
        filters.consensusOnly &&
        (!c.consensusPlan || c.consensusPlan.action === 'WAIT' || Math.abs(c.consensusPlan.tp1Pct) <= MIN_TRADE_PROFIT_PCT + 1e-9)
      ) {
        continue;
      }
      if (longOnlyMode && c.consensusPlan?.action === 'SHORT') continue;
      matches.push({
        symbol: c.asset.symbol,
        assetClass: 'crypto',
        price: c.asset.currentPrice,
        plan: c.consensusPlan ?? null,
      });
    }
  } else {
    for (const s of stocks) {
      const score = s.signal.score;
      const effBias = longOnlyMode && s.trend === 'Bearish' ? 'Neutral' : s.trend;
      if (filters.bias === 'bullish' && effBias !== 'Bullish') continue;
      if (filters.bias === 'bearish' && (longOnlyMode || effBias !== 'Bearish')) continue;
      if (typeof filters.minScore === 'number' && Math.abs(score) < filters.minScore) continue;
      if (typeof filters.minRsi === 'number' && (s.rsi14 === null || s.rsi14 < filters.minRsi)) continue;
      if (typeof filters.maxRsi === 'number' && (s.rsi14 === null || s.rsi14 > filters.maxRsi)) continue;
      if (typeof filters.minRvol === 'number' && (s.relativeVolume === null || s.relativeVolume < filters.minRvol)) continue;
      if (
        filters.consensusOnly &&
        (!s.consensusPlan || s.consensusPlan.action === 'WAIT' || Math.abs(s.consensusPlan.tp1Pct) <= MIN_TRADE_PROFIT_PCT + 1e-9)
      ) {
        continue;
      }
      if (longOnlyMode && s.consensusPlan?.action === 'SHORT') continue;
      matches.push({
        symbol: s.symbol,
        assetClass: 'stock',
        price: s.currentPrice,
        plan: s.consensusPlan ?? null,
      });
    }
  }

  return matches.slice(0, 12);
}
