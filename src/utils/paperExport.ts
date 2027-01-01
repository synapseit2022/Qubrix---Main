import type { PaperTradeRecord } from '../types/quant.ts';

export type PaperAuditExportScope = 'all' | 'open' | 'closed';

/**
 * Escapes and neutralizes a cell for CSV export, preventing spreadsheet formula injection
 * (`=`, `+`, `-`, `@`, tab, carriage-return) while keeping finite numbers unquoted.
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'true' : 'false';

  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildPaperTradesCsv(trades: PaperTradeRecord[]): string {
  const headers = [
    'ID',
    'Symbol',
    'AssetClass',
    'Side',
    'Status',
    'EntryPrice',
    'ExitPrice',
    'SizeUSD',
    'Leverage',
    'StopLoss',
    'TakeProfit1',
    'TakeProfit2',
    'TrailingBreakeven',
    'PartialClosedPct',
    'RealizedPnlUSD',
    'RealizedPnlPct',
    'RealizedRMultiple',
    'CloseReason',
    'OpenedAt',
    'ClosedAt',
    'Notes',
  ];

  const rows = trades.map((t) =>
    [
      csvCell(t.id),
      csvCell(t.symbol),
      csvCell(t.assetClass || 'crypto'),
      csvCell(t.side),
      csvCell(t.status),
      csvCell(t.entryPrice),
      csvCell(t.exitPrice ?? ''),
      csvCell(t.sizeUsd),
      csvCell(t.leverage),
      csvCell(t.stopLoss ?? ''),
      csvCell(t.takeProfit ?? ''),
      csvCell(t.takeProfit2 ?? ''),
      csvCell(Boolean(t.trailingBreakeven)),
      csvCell(t.partialClosedPct ?? 0),
      csvCell(t.realizedPnlUsd ?? ''),
      csvCell(t.realizedPnlPct ?? ''),
      csvCell(t.realizedRMultiple ?? ''),
      csvCell(t.closeReason ?? ''),
      csvCell(t.openedAt),
      csvCell(t.closedAt ?? ''),
      csvCell(t.notes || ''),
    ].join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

export function buildPaperTradesAuditJson(opts: {
  trades: PaperTradeRecord[];
  scope: PaperAuditExportScope;
  accountBaseUsd: number;
}): string {
  const { trades, scope, accountBaseUsd } = opts;
  const openCount = trades.filter((t) => t.status === 'open').length;
  const closed = trades.filter((t) => t.status === 'closed');
  const winCount = closed.filter((t) => (t.realizedPnlUsd ?? 0) > 0).length;
  const lossCount = closed.filter((t) => (t.realizedPnlUsd ?? 0) <= 0).length;
  const realizedNetUsd = Number(
    closed.reduce((acc, t) => acc + (t.realizedPnlUsd ?? 0), 0).toFixed(2)
  );
  const rValues = closed
    .map((t) => t.realizedRMultiple)
    .filter((v): v is number => v != null && Number.isFinite(v));
  const avgRMultiple =
    rValues.length > 0
      ? Number((rValues.reduce((a, b) => a + b, 0) / rValues.length).toFixed(4))
      : null;

  const payload = {
    schemaVersion: '1.0',
    platform: 'Qubrix by Zorted Labs',
    exportedAt: new Date().toISOString(),
    scope,
    accountBaseUsd,
    summary: {
      totalCount: trades.length,
      openCount,
      closedCount: closed.length,
      winCount,
      lossCount,
      winRatePct:
        closed.length > 0 ? Number(((winCount / closed.length) * 100).toFixed(2)) : null,
      realizedNetUsd,
      avgRMultiple,
    },
    executions: trades.map((t) => ({
      id: t.id,
      symbol: t.symbol,
      assetClass: t.assetClass || 'crypto',
      side: t.side,
      status: t.status,
      entryPrice: t.entryPrice,
      exitPrice: t.exitPrice ?? null,
      sizeUsd: t.sizeUsd,
      leverage: t.leverage,
      stopLoss: t.stopLoss ?? null,
      takeProfit1: t.takeProfit ?? null,
      takeProfit2: t.takeProfit2 ?? null,
      trailingBreakeven: Boolean(t.trailingBreakeven),
      partialClosedPct: t.partialClosedPct ?? 0,
      realizedPnlUsd: t.realizedPnlUsd ?? null,
      realizedPnlPct: t.realizedPnlPct ?? null,
      realizedRMultiple: t.realizedRMultiple ?? null,
      closeReason: t.closeReason ?? null,
      openedAt: t.openedAt,
      closedAt: t.closedAt ?? null,
      notes: t.notes || '',
    })),
  };

  return JSON.stringify(payload, null, 2);
}

export function triggerTextFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}
