import { CoinSummaryQuant, HorizonForecast, SignalLabel } from '../types/quant.ts';

export function isShortSignalLabel(label: SignalLabel): boolean {
  return label === 'Sell' || label === 'Strong Sell';
}

export function isLongSignalLabel(label: SignalLabel): boolean {
  return label === 'Buy' || label === 'Strong Buy';
}

export function getDisplaySignal(
  signal: { score: number; label: SignalLabel },
  longOnlyMode: boolean
): {
  label: SignalLabel;
  displayLabel: string;
  score: number;
  suppressedShort: boolean;
} {
  if (longOnlyMode && isShortSignalLabel(signal.label)) {
    return {
      label: 'Neutral',
      displayLabel: 'Short Off',
      score: 0,
      suppressedShort: true,
    };
  }
  return {
    label: signal.label,
    displayLabel: signal.label,
    score: signal.score,
    suppressedShort: false,
  };
}

export function isShortForecastIdea(forecast: HorizonForecast | null | undefined): boolean {
  return forecast?.priceIdea?.bias === 'Short';
}

export function isBearishScannerFlag(flag: string): boolean {
  const lower = flag.toLowerCase();
  return (
    lower.includes('bearish') ||
    lower.includes('overbought') ||
    lower.includes('buy-side liquidity sweep')
  );
}

export function filterLongOnlySummaries(summaries: CoinSummaryQuant[]): CoinSummaryQuant[] {
  return summaries.filter((s) => !isShortSignalLabel(s.signal.label) && s.signal.score > 0);
}
