import { AlphaTokenRecord } from '../types/quant.ts';

export type AlphaTopSortMetric =
  | 'volume'
  | 'change24h'
  | 'liquidity'
  | 'marketCap'
  | 'score'
  | 'price';

export const ALPHA_TOP_N_PRESETS = [3, 5, 10, 15, 20, 30, 50] as const;

export function getAlphaSortValue(
  item: AlphaTokenRecord,
  metric: AlphaTopSortMetric
): number {
  switch (metric) {
    case 'price':
      return item.verifiedPrice && item.verifiedPrice > 0 ? item.verifiedPrice : item.price;
    case 'change24h':
      return Number.isFinite(item.change24hPct) ? item.change24hPct : 0;
    case 'liquidity':
      return item.liquidityUsd ?? 0;
    case 'marketCap':
      return item.marketCapUsd ?? item.fdvUsd ?? 0;
    case 'score':
      return item.score ?? 0;
    case 'volume':
    default:
      return Number.isFinite(item.volume24hUsd) ? item.volume24hUsd : 0;
  }
}

export function sortAlphaTokens(
  tokens: AlphaTokenRecord[],
  sortBy: AlphaTopSortMetric = 'volume',
  sortDir: 'asc' | 'desc' = 'desc'
): AlphaTokenRecord[] {
  return [...tokens].sort((a, b) => {
    const diff = getAlphaSortValue(a, sortBy) - getAlphaSortValue(b, sortBy);
    return sortDir === 'asc' ? diff : -diff;
  });
}

export function selectTopAlphaTokens(
  tokens: AlphaTokenRecord[],
  options: {
    limit: number | 'ALL';
    sortBy?: AlphaTopSortMetric;
    sortDir?: 'asc' | 'desc';
  }
): AlphaTokenRecord[] {
  const sorted = sortAlphaTokens(
    tokens,
    options.sortBy ?? 'volume',
    options.sortDir ?? 'desc'
  );
  if (options.limit === 'ALL') {
    return sorted;
  }
  const n = Math.floor(Number(options.limit));
  if (!Number.isFinite(n) || n <= 0) {
    return sorted;
  }
  return sorted.slice(0, Math.min(sorted.length, n));
}

export function clampAlphaCustomTopN(rawValue: string | number, min = 1, max = 250): number | null {
  const parsed = typeof rawValue === 'number' ? rawValue : Number(String(rawValue).trim());
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.max(min, Math.min(max, Math.round(parsed)));
}
