import { CoinSummaryQuant } from '../types/quant.ts';

/**
 * Minimum projected TP1 profit percentage (strictly > 0.20%) required to clear
 * round-trip exchange fees. Setups/trades at or below 0.20% are skipped.
 */
export const MIN_TRADE_PROFIT_PCT = 0.20;

export function computeDirectionalMovePct(
  entryPrice: number | null | undefined,
  targetPrice: number | null | undefined,
  direction?: string | null
): number | null {
  if (
    typeof entryPrice !== 'number' ||
    typeof targetPrice !== 'number' ||
    !Number.isFinite(entryPrice) ||
    !Number.isFinite(targetPrice) ||
    entryPrice <= 0 ||
    targetPrice <= 0
  ) {
    return null;
  }
  const d = String(direction || '').toLowerCase();
  const isShort = d === 'short' || d === 'bearish';
  const pct = isShort
    ? ((entryPrice - targetPrice) / entryPrice) * 100
    : ((targetPrice - entryPrice) / entryPrice) * 100;
  return Number.isFinite(pct) ? pct : null;
}

export function meetsMinProfitThreshold(params: {
  entryPrice?: number | null;
  tp1?: number | null;
  expectedChangePct?: number | null;
  direction?: string | null;
  minPct?: number;
}): boolean {
  const minPct = params.minPct ?? MIN_TRADE_PROFIT_PCT;
  const fromPrices = computeDirectionalMovePct(params.entryPrice, params.tp1, params.direction);
  if (fromPrices !== null) {
    return fromPrices > minPct + 1e-9;
  }
  if (typeof params.expectedChangePct === 'number' && Number.isFinite(params.expectedChangePct)) {
    return Math.abs(params.expectedChangePct) > minPct + 1e-9;
  }
  return true;
}

export interface BullBearCandidate {
  summary: CoinSummaryQuant;
  direction: 'bullish' | 'bearish';
  probabilityScore: number; // 0..99 likelihood score
  reasons: string[];
}

function fmtSignedPct(val: number): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(2)}%`;
}

export function hasFullMtfSetup(summary: CoinSummaryQuant): boolean {
  return Boolean(
    summary.consensusPlan &&
      summary.forecast24h &&
      Array.isArray(summary.mtfConfluence) &&
      summary.mtfConfluence.length >= 6
  );
}

function candidateClearsFeeFloor(summary: CoinSummaryQuant, direction: 'bullish' | 'bearish'): boolean {
  const cp = summary.consensusPlan;
  if (cp && (cp.action === 'LONG' || cp.action === 'SHORT')) {
    const tp1Move = computeDirectionalMovePct(cp.entryPrice, cp.takeProfit1, cp.action);
    if (tp1Move !== null && tp1Move <= MIN_TRADE_PROFIT_PCT + 1e-9) return false;
    if (Math.abs(cp.tp1Pct) <= MIN_TRADE_PROFIT_PCT + 1e-9) return false;
  }
  const f = summary.forecast24h;
  if (f?.priceIdea) {
    const matchesDir =
      (direction === 'bullish' && f.priceIdea.bias === 'Long') ||
      (direction === 'bearish' && f.priceIdea.bias === 'Short');
    if (matchesDir && f.priceIdea.takeProfit1 > 0 && summary.asset.currentPrice > 0) {
      const move = computeDirectionalMovePct(summary.asset.currentPrice, f.priceIdea.takeProfit1, direction);
      if (move !== null && move <= MIN_TRADE_PROFIT_PCT + 1e-9) return false;
    }
  }
  if (cp && Math.abs(cp.tp1Pct) <= MIN_TRADE_PROFIT_PCT + 1e-9 && (!f?.priceIdea || f.priceIdea.bias === 'Neutral')) {
    return false;
  }
  return true;
}

export function classifyBullBearCandidates(summaries: CoinSummaryQuant[]): {
  bullish: BullBearCandidate[];
  bearish: BullBearCandidate[];
} {
  const bullish: BullBearCandidate[] = [];
  const bearish: BullBearCandidate[] = [];

  for (const s of summaries) {
    const f24 = s.forecast24h;
    const cp = s.consensusPlan;
    const score = s.signal.score;
    const chg = s.asset.change24hPct;
    const rsi = s.rsi14;
    const flags = s.scannerFlags || [];

    let bullPoints = 0;
    let bearPoints = 0;
    const bullReasons: string[] = [];
    const bearReasons: string[] = [];

    if (cp) {
      const totalTf = Math.max(1, cp.totalTimeframes);
      const alignBoost = Math.round((cp.alignedTimeframes / totalTf) * 12);
      if (cp.action === 'LONG') {
        bullPoints += 14 + alignBoost;
        bullReasons.push(`MTF LONG (${cp.alignedTimeframes}/${totalTf} TFs)`);
      } else if (cp.action === 'SHORT') {
        bearPoints += 14 + alignBoost;
        bearReasons.push(`MTF SHORT (${cp.alignedTimeframes}/${totalTf} TFs)`);
      } else if (cp.alignmentStatus === 'pullback_uptrend') {
        bullPoints += 8;
        bullReasons.push(`MTF Bull Pullback (${cp.alignedTimeframes}/${totalTf} TFs)`);
      } else if (cp.alignmentStatus === 'bounce_downtrend') {
        bearPoints += 8;
        bearReasons.push(`MTF Bear Bounce (${cp.alignedTimeframes}/${totalTf} TFs)`);
      }
    }

    if (f24) {
      if (f24.bullishProb >= 54) {
        bullPoints += Math.round((f24.bullishProb - 45) * 1.4);
        bullReasons.push(`ML Bull Prob ${f24.bullishProb}%`);
      }
      if (f24.bearishProb >= 54) {
        bearPoints += Math.round((f24.bearishProb - 45) * 1.4);
        bearReasons.push(`ML Bear Prob ${f24.bearishProb}%`);
      }
      if (f24.expectedChangePct >= 1.2) {
        bullPoints += Math.min(20, Math.round(f24.expectedChangePct * 4));
        bullReasons.push(`24H Target ${fmtSignedPct(f24.expectedChangePct)}`);
      } else if (f24.expectedChangePct <= -1.2) {
        bearPoints += Math.min(20, Math.round(Math.abs(f24.expectedChangePct) * 4));
        bearReasons.push(`24H Target ${fmtSignedPct(f24.expectedChangePct)}`);
      }
    }

    if (score >= 16) {
      bullPoints += Math.round(score * 0.65);
      bullReasons.push(`${s.signal.label} (+${score})`);
    } else if (score <= -16) {
      bearPoints += Math.round(Math.abs(score) * 0.65);
      bearReasons.push(`${s.signal.label} (${score})`);
    }

    if (s.macdCrossover === 'bullish') {
      bullPoints += 16;
      bullReasons.push('MACD Bullish Cross');
    } else if (s.macdCrossover === 'bearish') {
      bearPoints += 16;
      bearReasons.push('MACD Bearish Cross');
    }

    if (rsi !== null) {
      if (rsi <= 34) {
        bullPoints += 14;
        bullReasons.push(`Oversold Reversal RSI ${rsi.toFixed(1)}`);
      } else if (rsi >= 68) {
        bearPoints += 14;
        bearReasons.push(`Overbought Exhaustion RSI ${rsi.toFixed(1)}`);
      }
    }

    for (const f of flags) {
      if (
        f.includes('Bullish') ||
        f.includes('Sell-Side Liquidity Sweep') ||
        f.includes('Institutional Buying') ||
        f.includes('Short Squeeze') ||
        f.includes('Oversold')
      ) {
        bullPoints += 10;
        if (!bullReasons.includes(f)) bullReasons.push(f);
      } else if (
        f.includes('Bearish') ||
        f.includes('Buy-Side Liquidity Sweep') ||
        f.includes('Long Squeeze') ||
        f.includes('Overbought')
      ) {
        bearPoints += 10;
        if (!bearReasons.includes(f)) bearReasons.push(f);
      } else if (f === 'TTM Volatility Squeeze' || f === 'Volume Breakout') {
        if (chg >= 0) {
          bullPoints += 8;
          bullReasons.push(f);
        } else {
          bearPoints += 8;
          bearReasons.push(f);
        }
      }
    }

    if (chg >= 3.5) {
      bullPoints += Math.min(18, Math.round(chg * 1.8));
      bullReasons.push(`Live Momentum ${fmtSignedPct(chg)}`);
    } else if (chg <= -3.5) {
      bearPoints += Math.min(18, Math.round(Math.abs(chg) * 1.8));
      bearReasons.push(`Live Drawdown ${fmtSignedPct(chg)}`);
    }

    const mtfOpposesBull =
      cp != null && (cp.action === 'SHORT' || cp.alignmentStatus === 'bounce_downtrend');
    const mtfOpposesBear =
      cp != null && (cp.action === 'LONG' || cp.alignmentStatus === 'pullback_uptrend');

    if (
      !mtfOpposesBull &&
      bullPoints >= 22 &&
      bullPoints > bearPoints + 6 &&
      candidateClearsFeeFloor(s, 'bullish')
    ) {
      bullish.push({
        summary: s,
        direction: 'bullish',
        probabilityScore: Math.min(96, Math.max(52, 42 + bullPoints)),
        reasons: bullReasons.slice(0, 4),
      });
    } else if (
      !mtfOpposesBear &&
      bearPoints >= 22 &&
      bearPoints > bullPoints + 6 &&
      candidateClearsFeeFloor(s, 'bearish')
    ) {
      bearish.push({
        summary: s,
        direction: 'bearish',
        probabilityScore: Math.min(96, Math.max(52, 42 + bearPoints)),
        reasons: bearReasons.slice(0, 4),
      });
    }
  }

  bullish.sort((a, b) => b.probabilityScore - a.probabilityScore);
  bearish.sort((a, b) => b.probabilityScore - a.probabilityScore);

  return { bullish, bearish };
}
