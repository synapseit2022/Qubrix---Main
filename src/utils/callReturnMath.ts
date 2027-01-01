import { BullBearGoalStatus } from '../types/quant.ts';

/**
 * Deterministic locked Call Return % calculation anchored to original Entry Price
 * and the triggered level price (Hit_Price: TP1, TP2, or SL).
 * - LONG / BUY ('bullish'):  ((Hit_Price - Entry_Price) / Entry_Price) * 100
 * - SHORT / SELL ('bearish'): ((Entry_Price - Hit_Price) / Entry_Price) * 100
 */
export function calculateLockedCallReturnPct(
  entryPrice: number,
  hitPrice: number,
  direction: 'bullish' | 'bearish' | 'LONG' | 'SHORT'
): number | null {
  if (
    !Number.isFinite(entryPrice) ||
    entryPrice <= 0 ||
    !Number.isFinite(hitPrice) ||
    hitPrice <= 0
  ) {
    return null;
  }
  const isLong = direction === 'bullish' || direction === 'LONG';
  const raw = isLong
    ? ((hitPrice - entryPrice) / entryPrice) * 100
    : ((entryPrice - hitPrice) / entryPrice) * 100;
  return Number(raw.toFixed(2));
}

/**
 * Computes progress (%) toward TP1 while a call is still Pending/Active.
 * Returns 100 once TP1 or TP2 is reached, or null for non-pending/stopped calls.
 */
export function resolveProgressToGoalPct(
  entryPrice: number,
  goalPrice: number,
  livePrice: number | null | undefined,
  direction: 'bullish' | 'bearish',
  status: BullBearGoalStatus
): number | null {
  if (status === 'GOAL_HIT' || status === 'STRETCH_GOAL_HIT') return 100;
  if (status !== 'PENDING') return null;
  if (!livePrice || !Number.isFinite(livePrice) || livePrice <= 0) return null;
  const denom = Math.abs(goalPrice - entryPrice);
  if (denom <= 0) return null;
  const move = direction === 'bullish' ? livePrice - entryPrice : entryPrice - livePrice;
  return Number(Math.max(-100, Math.min(150, (move / denom) * 100)).toFixed(1));
}

export function isTargetAchievementStatus(status: BullBearGoalStatus): boolean {
  return status === 'GOAL_HIT' || status === 'STRETCH_GOAL_HIT';
}

export function getGoalStatusRank(status: BullBearGoalStatus): number {
  switch (status) {
    case 'STRETCH_GOAL_HIT':
      return 5;
    case 'GOAL_HIT':
      return 4;
    case 'DIR_CORRECT':
      return 3;
    case 'STOP_HIT':
    case 'MISSED':
      return 2;
    default:
      return 0;
  }
}

export function buildAnnouncementRef(
  symbol: string,
  createdAt?: string | Date | number | null,
  recordId?: string | number | null
): string {
  const cleanSym = String(symbol || 'ASSET')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  const dt = createdAt ? new Date(createdAt) : new Date();
  const validDt = Number.isFinite(dt.getTime()) ? dt : new Date();
  const ymd = validDt.toISOString().slice(0, 10).replace(/-/g, '');
  if (recordId != null && String(recordId).trim() !== '') {
    const cleanId = String(recordId)
      .toUpperCase()
      .replace(/^RADAR-/, 'R')
      .replace(/^FORECAST-/, 'F')
      .replace(/[^A-Z0-9]/g, '');
    return `QBX-${cleanSym}-${ymd}-${cleanId}`;
  }
  const hm = validDt.toISOString().slice(11, 16).replace(':', '');
  return `QBX-${cleanSym}-${ymd}-${hm}`;
}
