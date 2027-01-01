import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  Compass,
  Search,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { AlertRule, CoinSummaryQuant, StockAssetSummary } from '../types/quant.ts';
import { formatPct, formatPrice } from '../utils/format.ts';

export interface PaletteNavItem {
  id: string;
  label: string;
  subtitle?: string;
}

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  summaries: CoinSummaryQuant[];
  stockSummaries: StockAssetSummary[];
  alerts: AlertRule[];
  navItems: PaletteNavItem[];
  cryptoAllowed: boolean;
  stockAllowed: boolean;
  onSelectCoin: (symbol: string) => void;
  onSelectStock: (symbol: string) => void;
  onNavigateTab: (tabId: string) => void;
}

interface PaletteRow {
  key: string;
  group: 'Crypto Asset' | 'Stock / ETF' | 'Terminal View' | 'Active Alert';
  title: string;
  subtitle: string;
  rightText?: string;
  rightPositive?: boolean | null;
  onExecute: () => void;
}

export function CommandPaletteModal({
  isOpen,
  onClose,
  summaries,
  stockSummaries,
  alerts,
  navItems,
  cryptoAllowed,
  stockAllowed,
  onSelectCoin,
  onSelectStock,
  onNavigateTab,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const rows = useMemo<PaletteRow[]>(() => {
    const q = query.trim().toLowerCase();
    const out: PaletteRow[] = [];

    if (cryptoAllowed) {
      const cryptoMatches = summaries
        .filter((c) => {
          if (!q) return true;
          return (
            c.asset.symbol.toLowerCase().includes(q) ||
            c.asset.name.toLowerCase().includes(q)
          );
        })
        .slice(0, q ? 10 : 5);
      for (const c of cryptoMatches) {
        out.push({
          key: `crypto-${c.asset.symbol}`,
          group: 'Crypto Asset',
          title: `${c.asset.symbol} · ${c.asset.name}`,
          subtitle: `${c.consensusPlan?.action ?? 'WAIT'} MTF · RSI ${
            c.rsi14 != null ? c.rsi14.toFixed(0) : '—'
          }`,
          rightText: `${formatPrice(c.asset.currentPrice)} (${formatPct(c.asset.change24hPct, 1)})`,
          rightPositive: c.asset.change24hPct >= 0,
          onExecute: () => {
            onSelectCoin(c.asset.symbol);
            onClose();
          },
        });
      }
    }

    if (stockAllowed) {
      const stockMatches = stockSummaries
        .filter((s) => {
          if (!q) return true;
          return (
            s.symbol.toLowerCase().includes(q) ||
            s.name.toLowerCase().includes(q) ||
            s.sector.toLowerCase().includes(q)
          );
        })
        .slice(0, q ? 10 : 5);
      for (const s of stockMatches) {
        out.push({
          key: `stock-${s.symbol}`,
          group: 'Stock / ETF',
          title: `${s.symbol} · ${s.name}`,
          subtitle: `${s.sector} · ${s.consensusPlan?.action ?? 'WAIT'} MTF`,
          rightText: `${formatPrice(s.currentPrice)} (${formatPct(s.change1dPct, 1)})`,
          rightPositive: s.change1dPct >= 0,
          onExecute: () => {
            onSelectStock(s.symbol);
            onClose();
          },
        });
      }
    }

    const navMatches = navItems.filter((n) => {
      if (!q) return true;
      return (
        n.label.toLowerCase().includes(q) ||
        n.id.toLowerCase().includes(q) ||
        (n.subtitle || '').toLowerCase().includes(q)
      );
    });
    for (const n of navMatches.slice(0, q ? 8 : 5)) {
      out.push({
        key: `nav-${n.id}`,
        group: 'Terminal View',
        title: n.label,
        subtitle: n.subtitle || 'Jump directly to terminal workspace',
        onExecute: () => {
          onNavigateTab(n.id);
          onClose();
        },
      });
    }

    const alertMatches = alerts.filter((a) => {
      if (!q) return a.isActive;
      return (
        a.symbol.toLowerCase().includes(q) ||
        a.conditionType.toLowerCase().includes(q)
      );
    });
    for (const a of alertMatches.slice(0, 5)) {
      out.push({
        key: `alert-${a.id}`,
        group: 'Active Alert',
        title: `${a.symbol} · ${a.conditionType}`,
        subtitle: `Threshold ${a.threshold} (${a.timeframe}) · ${a.isActive ? 'Monitoring' : 'Triggered'}`,
        onExecute: () => {
          if (a.assetClass === 'stock' && stockAllowed) {
            onSelectStock(a.symbol);
          } else if (cryptoAllowed) {
            onSelectCoin(a.symbol);
          }
          onClose();
        },
      });
    }

    return out;
  }, [
    query,
    summaries,
    stockSummaries,
    navItems,
    alerts,
    cryptoAllowed,
    stockAllowed,
    onSelectCoin,
    onSelectStock,
    onNavigateTab,
    onClose,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (rows.length > 0 ? (prev + 1) % rows.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          rows.length > 0 ? (prev - 1 + rows.length) % rows.length : 0
        );
      } else if (e.key === 'Enter') {
        const active = rows[selectedIndex];
        if (active) {
          e.preventDefault();
          active.onExecute();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, rows, selectedIndex, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-black/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Global Command Palette"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl qb-panel-elevated border border-slate-200 dark:border-white/[0.12] overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-slate-200 dark:border-white/[0.08] flex items-center gap-3 bg-slate-50 dark:bg-[#080C14]">
          <Search className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search any crypto coin, stock ticker, terminal view, or alert..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
          />
          <span className="hidden sm:inline font-mono text-[10px] px-1.5 py-0.5 rounded border border-slate-300 dark:border-white/[0.12] text-slate-500 dark:text-slate-400">
            ESC
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[58vh] overflow-y-auto divide-y divide-slate-200 dark:divide-white/[0.05]">
          {rows.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No matching coins, stocks, views, or alerts found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            rows.map((row, idx) => {
              const selected = idx === selectedIndex;
              return (
                <button
                  key={row.key}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={row.onExecute}
                  className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                    selected
                      ? 'bg-sky-500/15'
                      : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        row.group === 'Crypto Asset'
                          ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                          : row.group === 'Stock / ETF'
                            ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                            : row.group === 'Active Alert'
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                              : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                      }`}
                    >
                      {row.group === 'Crypto Asset' ? (
                        <Activity className="w-3.5 h-3.5" />
                      ) : row.group === 'Stock / ETF' ? (
                        <TrendingUp className="w-3.5 h-3.5" />
                      ) : row.group === 'Active Alert' ? (
                        <Bell className="w-3.5 h-3.5" />
                      ) : (
                        <Compass className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {row.title}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                          {row.group}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {row.subtitle}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {row.rightText && (
                      <span
                        className={`font-mono tabular-nums text-xs font-medium ${
                          row.rightPositive === true
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : row.rightPositive === false
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {row.rightText}
                      </span>
                    )}
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#080C14] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="w-3 h-3 text-sky-500" />
            ↑ ↓ Navigate · Enter Open
          </span>
          <span>Ctrl+K / Cmd+K</span>
        </div>
      </div>
    </div>
  );
}
