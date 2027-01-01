import { SignalLabel } from '../types/quant.ts';

export function formatPrice(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  if (abs === 0) return '$0.00';
  if (abs >= 1000) return `$${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (abs >= 1) return `$${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  if (abs >= 0.01) return `$${val.toFixed(4)}`;
  if (abs >= 0.0001) return `$${val.toFixed(6)}`;
  const leadingZeros = Math.max(0, Math.floor(-Math.log10(abs)));
  const decimals = Math.min(10, Math.max(6, leadingZeros + 4));
  const raw = val.toFixed(decimals);
  // Trim trailing zeros only past 6 decimals so micro-cap tokens remain legible
  return `$${decimals > 6 ? raw.replace(/0+$/, '') : raw}`;
}

export function formatCompactUsd(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val) || val === 0) return '—';
  const abs = Math.abs(val);
  if (abs >= 1e12) return `$${(val / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(val / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(val / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `$${(val / 1e3).toFixed(1)}K`;
  return `$${val.toFixed(2)}`;
}

export function formatPct(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(digits)}%`;
}

export function formatTimestamp(ts: number | string | null | undefined): string {
  if (!ts) return '—';
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatShortDate(ts: number | string): string {
  const d = new Date(ts);
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function formatCandleAxisTick(ts: number | string, timeframe: string): string {
  const d = new Date(ts);
  if (timeframe === '1d') {
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
  if (timeframe === '4h' || timeframe === '6h' || timeframe === '12h') {
    return d.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit' });
  }
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function getTimeframeDurationMs(timeframe: string): number {
  switch (timeframe) {
    case '15m':
      return 15 * 60_000;
    case '30m':
      return 30 * 60_000;
    case '2h':
      return 2 * 3_600_000;
    case '4h':
      return 4 * 3_600_000;
    case '6h':
      return 6 * 3_600_000;
    case '12h':
      return 12 * 3_600_000;
    case '1d':
      return 24 * 3_600_000;
    default:
      return 3_600_000;
  }
}

export function formatCountdownMs(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function getSignalStyles(label: SignalLabel): {
  text: string;
  bg: string;
  border: string;
  dot: string;
} {
  switch (label) {
    case 'Strong Buy':
      return {
        text: 'text-emerald-700 dark:text-emerald-300',
        bg: 'bg-emerald-50 dark:bg-emerald-500/12',
        border: 'border-emerald-200 dark:border-emerald-500/25',
        dot: 'bg-emerald-500 dark:bg-emerald-400',
      };
    case 'Buy':
      return {
        text: 'text-emerald-700/90 dark:text-emerald-300/90',
        bg: 'bg-emerald-50/70 dark:bg-emerald-500/[0.08]',
        border: 'border-emerald-200/80 dark:border-emerald-500/20',
        dot: 'bg-emerald-500/85 dark:bg-emerald-400/80',
      };
    case 'Strong Sell':
      return {
        text: 'text-rose-700 dark:text-rose-300',
        bg: 'bg-rose-50 dark:bg-rose-500/12',
        border: 'border-rose-200 dark:border-rose-500/25',
        dot: 'bg-rose-500 dark:bg-rose-400',
      };
    case 'Sell':
      return {
        text: 'text-rose-700/90 dark:text-rose-300/90',
        bg: 'bg-rose-50/70 dark:bg-rose-500/[0.08]',
        border: 'border-rose-200/80 dark:border-rose-500/20',
        dot: 'bg-rose-500/85 dark:bg-rose-400/80',
      };
    default:
      return {
        text: 'text-slate-600 dark:text-slate-300',
        bg: 'bg-slate-100 dark:bg-slate-500/12',
        border: 'border-slate-200 dark:border-slate-500/20',
        dot: 'bg-slate-400',
      };
  }
}
