import { CoinSummaryQuant } from '../types/quant.ts';
import { isShortSignalLabel } from './signalMode.ts';

export type PriceBracketFilter = 'ALL' | 'UNDER_1' | '1_50' | '50_PLUS';

export type PerformanceRangePreset =
  | 'ALL'
  | 'STRONG_GAINERS'
  | 'MODERATE_GAINERS'
  | 'FLAT'
  | 'PULLBACKS'
  | 'DEEP_SELLOFF'
  | 'CUSTOM';

export type VolumeThresholdPreset = 'ALL' | '1M' | '10M' | '50M' | '250M' | '1B';

export type MarketCapSegment = 'ALL' | 'LARGE' | 'MID' | 'SMALL' | 'MICRO' | 'UNRANKED';

export const VOLUME_THRESHOLD_USD: Record<VolumeThresholdPreset, number> = {
  ALL: 0,
  '1M': 1_000_000,
  '10M': 10_000_000,
  '50M': 50_000_000,
  '250M': 250_000_000,
  '1B': 1_000_000_000,
};

export interface ScannerFilterOptions {
  search?: string;
  priceBracket?: PriceBracketFilter;
  performancePreset?: PerformanceRangePreset;
  perfMinPct?: number | null;
  perfMaxPct?: number | null;
  volumeThreshold?: VolumeThresholdPreset;
  marketCapSegment?: MarketCapSegment;
  activeCategory?: string;
  minAbsScore?: number;
  longOnlyMode?: boolean;
}

export function matchesPerformanceRange(
  change24hPct: number,
  preset: PerformanceRangePreset,
  customMinPct: number | null = null,
  customMaxPct: number | null = null
): boolean {
  if (!Number.isFinite(change24hPct)) return false;

  switch (preset) {
    case 'ALL':
      return true;
    case 'STRONG_GAINERS':
      return change24hPct >= 5;
    case 'MODERATE_GAINERS':
      return change24hPct >= 1 && change24hPct < 5;
    case 'FLAT':
      return change24hPct > -1 && change24hPct < 1;
    case 'PULLBACKS':
      return change24hPct > -5 && change24hPct <= -1;
    case 'DEEP_SELLOFF':
      return change24hPct <= -5;
    case 'CUSTOM': {
      if (customMinPct !== null && Number.isFinite(customMinPct) && change24hPct < customMinPct) {
        return false;
      }
      if (customMaxPct !== null && Number.isFinite(customMaxPct) && change24hPct > customMaxPct) {
        return false;
      }
      return true;
    }
    default:
      return true;
  }
}

export function matchesVolumeThreshold(
  volume24h: number,
  threshold: VolumeThresholdPreset
): boolean {
  const minVol = VOLUME_THRESHOLD_USD[threshold] ?? 0;
  if (minVol <= 0) return true;
  return Number.isFinite(volume24h) && volume24h >= minVol;
}

export function matchesPriceBracket(price: number, bracket: PriceBracketFilter): boolean {
  if (bracket === 'ALL') return true;
  if (!Number.isFinite(price) || price <= 0) return false;
  if (bracket === 'UNDER_1') return price < 1;
  if (bracket === '1_50') return price >= 1 && price <= 50;
  if (bracket === '50_PLUS') return price > 50;
  return true;
}

export function matchesMarketCapSegment(
  marketCap: number | null,
  segment: MarketCapSegment
): boolean {
  if (segment === 'ALL') return true;
  if (segment === 'UNRANKED') {
    return marketCap === null || !Number.isFinite(marketCap) || marketCap <= 0;
  }
  if (marketCap === null || !Number.isFinite(marketCap) || marketCap <= 0) {
    return false;
  }

  switch (segment) {
    case 'LARGE':
      return marketCap >= 10_000_000_000;
    case 'MID':
      return marketCap >= 1_000_000_000 && marketCap < 10_000_000_000;
    case 'SMALL':
      return marketCap >= 100_000_000 && marketCap < 1_000_000_000;
    case 'MICRO':
      return marketCap < 100_000_000;
    default:
      return true;
  }
}

export function filterScannerOpportunities(
  summaries: CoinSummaryQuant[],
  options: ScannerFilterOptions
): CoinSummaryQuant[] {
  const q = (options.search || '').trim().toLowerCase();
  const priceBracket = options.priceBracket ?? 'ALL';
  const performancePreset = options.performancePreset ?? 'ALL';
  const perfMinPct = options.perfMinPct ?? null;
  const perfMaxPct = options.perfMaxPct ?? null;
  const volumeThreshold = options.volumeThreshold ?? 'ALL';
  const marketCapSegment = options.marketCapSegment ?? 'ALL';
  const activeCategory = options.activeCategory ?? 'All Setups';
  const minAbsScore = options.minAbsScore ?? 0;
  const longOnlyMode = Boolean(options.longOnlyMode);

  return summaries
    .filter((s) => {
      if (longOnlyMode && (isShortSignalLabel(s.signal.label) || s.signal.score <= 0)) {
        return false;
      }
      return s.scannerFlags.length > 0 || Math.abs(s.signal.score) >= 25;
    })
    .filter((s) => {
      if (q && !s.asset.symbol.toLowerCase().includes(q) && !s.asset.name.toLowerCase().includes(q)) {
        return false;
      }
      if (!matchesPriceBracket(s.asset.currentPrice, priceBracket)) return false;

      if (!matchesPerformanceRange(s.asset.change24hPct, performancePreset, perfMinPct, perfMaxPct)) {
        return false;
      }
      if (!matchesVolumeThreshold(s.asset.volume24h, volumeThreshold)) {
        return false;
      }
      if (!matchesMarketCapSegment(s.asset.marketCap, marketCapSegment)) {
        return false;
      }
      if (activeCategory !== 'All Setups' && !s.scannerFlags.includes(activeCategory)) {
        return false;
      }
      if (Math.abs(s.signal.score) < minAbsScore) return false;
      return true;
    })
    .sort((a, b) =>
      longOnlyMode
        ? b.signal.score - a.signal.score
        : Math.abs(b.signal.score) - Math.abs(a.signal.score)
    );
}
