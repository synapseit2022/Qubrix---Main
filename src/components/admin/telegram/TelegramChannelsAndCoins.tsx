import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CheckCircle2,
  Coins,
  Copy,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  TELEGRAM_CATEGORIES,
  TelegramAutomationSettingsDto,
  TelegramCoinRuleDto,
  TelegramDestinationDto,
  TelegramDestinationType,
  TelegramEventType,
} from '../../../types/telegram.ts';
import { formatTimestamp } from '../../../utils/format.ts';
import {
  buildShariahScreeningCsv,
  SHARIAH_CANDIDATE_SYMBOLS,
  SHARIAH_DISCLAIMER,
  SHARIAH_SCREENED_COINS,
  SHARIAH_SUMMARY_TOTALS,
  type ShariahStatus,
} from '../../../data/shariahScreening.ts';

interface ApiCallFn {
  (path: string, init?: RequestInit): Promise<Response>;
}

const EVENT_ROWS: Array<{
  type: TelegramEventType;
  label: string;
  group: string;
  note: string;
}> = [
  { type: 'NEW_SIGNAL', label: 'New Trade Signal', group: 'Signals', note: 'Verified trade plan with entry, SL, TP1/TP2, R:R & Signal ID.' },
  { type: 'TP1_HIT', label: 'TP1 Hit (Confirmed)', group: 'Take Profit', note: 'Only fires on confirmed exchange/grader TP1 reach.' },
  { type: 'TP2_HIT', label: 'TP2 Hit (Confirmed)', group: 'Take Profit', note: 'Only fires on confirmed TP2 / stretch goal reach.' },
  { type: 'TP3_HIT', label: 'TP3 Hit (Confirmed)', group: 'Take Profit', note: 'Only fires when TP3 target exists and is confirmed.' },
  { type: 'SL_PRICE_TOUCHED', label: 'SL Price Touched', group: 'Stop Loss', note: 'Price touched SL level (not an execution confirmation).' },
  { type: 'SL_ORDER_SUBMITTED', label: 'SL Order Submitted', group: 'Stop Loss', note: 'Order sent to venue; fill still pending.' },
  { type: 'SL_ORDER_EXECUTED', label: 'SL Order Executed', group: 'Stop Loss', note: 'Venue reported execution.' },
  { type: 'SL_CONFIRMED', label: 'SL Confirmed Hit', group: 'Stop Loss', note: 'Final verified stop-loss settlement event.' },
  { type: 'TRADE_CLOSED_MANUAL', label: 'Trade Closed Manually', group: 'Lifecycle', note: 'Manual closure recorded by engine.' },
  { type: 'TRADE_CANCELLED', label: 'Trade Cancelled', group: 'Lifecycle', note: 'Pending trade plan cancelled.' },
  { type: 'TRADE_EXPIRED', label: 'Trade Expired', group: 'Lifecycle', note: 'Horizon elapsed without target/SL.' },
  { type: 'BREAK_EVEN_REACHED', label: 'Break-Even Reached', group: 'Lifecycle', note: 'Trailing stop moved to entry.' },
  { type: 'PARTIAL_PROFIT_BOOKED', label: 'Partial Profit Booked', group: 'Lifecycle', note: 'Partial scale-out executed.' },
  { type: 'TRAILING_STOP_ACTIVATED', label: 'Trailing Stop Activated', group: 'Lifecycle', note: 'Dynamic trailing stop enabled.' },
  { type: 'ENTRY_ORDER_FILLED', label: 'Entry Order Filled', group: 'Lifecycle', note: 'Entry fill verified.' },
  { type: 'ENTRY_ORDER_CANCELLED', label: 'Entry Order Cancelled', group: 'Lifecycle', note: 'Unfilled entry order cancelled.' },
  { type: 'PLAN_INVALIDATED', label: 'Trading Plan Invalidated', group: 'Lifecycle', note: 'Structure invalidated before entry.' },
  { type: 'SYSTEM_STATUS', label: 'System Status Alert', group: 'System', note: 'Feed health or operational notice.' },
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

function downloadSampleCoinsWorkbook() {
  const ws = XLSX.utils.aoa_to_sheet([
    ['Symbol', 'Enabled', 'NewSignal', 'TP', 'SL'],
    ['BTC', 'ON', 'ON', 'ON', 'ON'],
    ['ETH', 'ON', 'ON', 'ON', 'ON'],
    ['SOL', 'ON', 'ON', 'ON', 'ON'],
    ['BNB', 'ON', 'ON', 'ON', 'ON'],
    ['XRP', 'ON', 'ON', 'ON', 'ON'],
    ['AVAX', 'ON', 'ON', 'ON', 'ON'],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Coins');
  XLSX.writeFile(wb, 'telegram-coins-template.xlsx');
}

function parseCoinListInput(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\s,;]+/)
        .map((s) => s.toUpperCase().replace('/USDT', '').replace(/^\$/, '').trim())
        .filter((s) => /^[A-Z0-9]{1,15}$/.test(s))
    )
  );
}

export const DestinationsSection: React.FC<{
  destinations: TelegramDestinationDto[];
  apiFetch: ApiCallFn;
  onRefresh: () => Promise<void>;
  notify: (type: 'ok' | 'err', text: string) => void;
}> = ({ destinations, apiFetch, onRefresh, notify }) => {
  const [editing, setEditing] = useState<Partial<TelegramDestinationDto> | null>(null);
  const [allowedCoinsText, setAllowedCoinsText] = useState('');
  const [blockedCoinsText, setBlockedCoinsText] = useState('');
  const [busyId, setBusyId] = useState<number | 'save' | 'bulk' | null>(null);
  const [channelSearch, setChannelSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [cloneTarget, setCloneTarget] = useState<TelegramDestinationDto | null>(null);
  const [cloneName, setCloneName] = useState('');
  const [cloneChatId, setCloneChatId] = useState('');
  const [excelTargetIds, setExcelTargetIds] = useState<number[]>([]);
  const [excelMode, setExcelMode] = useState<'merge' | 'replace'>('replace');
  const [excelPolicyMode, setExcelPolicyMode] = useState<'allowlist' | 'denylist'>('allowlist');
  const [showExcelPanel, setShowExcelPanel] = useState(false);
  const [expandedCoinsIds, setExpandedCoinsIds] = useState<number[]>([]);
  const excelInputRef = useRef<HTMLInputElement>(null);

  const filteredDestinations = useMemo(() => {
    const q = channelSearch.trim().toLowerCase();
    if (!q) return destinations;
    return destinations.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.chatId.toLowerCase().includes(q) ||
        d.allowedCoins.some((c) => c.toLowerCase().includes(q))
    );
  }, [destinations, channelSearch]);

  const openNew = () => {
    setEditing({
      name: '',
      chatId: '',
      destinationType: 'channel',
      enabled: true,
      allowedCategories: ['new_signal', 'tp_hit', 'sl_hit', 'coin_update'],
      approvalRequiredCategories: ['breaking_news', 'macro_announcement', 'product_update', 'educational'],
      coinPolicyMode: 'inherit',
      allowedCoins: [],
      blockedCoins: [],
      notes: '',
    });
    setAllowedCoinsText('');
    setBlockedCoinsText('');
  };

  const openEdit = (d: TelegramDestinationDto) => {
    setEditing({ ...d });
    setAllowedCoinsText(d.allowedCoins.join(', '));
    setBlockedCoinsText(d.blockedCoins.join(', '));
  };

  const toggleInArray = (arr: string[], key: string) =>
    arr.includes(key) ? arr.filter((x) => x !== key) : [...arr, key];

  const toggleSelectId = (id: number) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const toggleExpandCoins = (id: number) =>
    setExpandedCoinsIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const handleSave = async () => {
    if (!editing) return;
    setBusyId('save');
    try {
      const res = await apiFetch('/api/admin/telegram/destinations', {
        method: 'POST',
        body: JSON.stringify({
          id: editing.id,
          name: editing.name || '',
          chatId: editing.chatId || '',
          destinationType: editing.destinationType || 'channel',
          enabled: editing.enabled ?? true,
          allowedCategories: editing.allowedCategories || [],
          approvalRequiredCategories: editing.approvalRequiredCategories || [],
          coinPolicyMode: editing.coinPolicyMode || 'inherit',
          allowedCoins: parseCoinListInput(allowedCoinsText),
          blockedCoins: parseCoinListInput(blockedCoinsText),
          notes: editing.notes || '',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save destination');
      notify('ok', editing.id ? 'Channel updated.' : 'Channel added.');
      setEditing(null);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Save failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleCloneSubmit = async () => {
    if (!cloneTarget) return;
    setBusyId('save');
    try {
      const res = await apiFetch(`/api/admin/telegram/destinations/${cloneTarget.id}/clone`, {
        method: 'POST',
        body: JSON.stringify({ name: cloneName, chatId: cloneChatId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to clone channel');
      notify('ok', `Created channel "${cloneName}".`);
      setCloneTarget(null);
      setCloneName('');
      setCloneChatId('');
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Clone failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleExcelUpload = async (file: File) => {
    setBusyId('bulk');
    try {
      const base64 = await fileToBase64(file);
      const targets = excelTargetIds.length > 0 ? excelTargetIds : selectedIds;
      const res = await apiFetch('/api/admin/telegram/coins/import-excel', {
        method: 'POST',
        body: JSON.stringify({
          filename: file.name,
          base64,
          destinationIds: targets,
          applyToAll: targets.length === 0,
          mode: excelMode,
          policyMode: excelPolicyMode,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Excel import failed');
      notify(
        'ok',
        `Imported ${json.importedCount} coin(s) into ${json.updatedDestinationsCount} channel(s): ${json.symbols.slice(0, 8).join(', ')}${json.symbols.length > 8 ? '…' : ''}.`
      );
      setShowExcelPanel(false);
      setExcelTargetIds([]);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Excel upload failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkToggleChannels = async (enable: boolean) => {
    setBusyId('bulk');
    try {
      const res = await apiFetch('/api/admin/telegram/coins/bulk-action', {
        method: 'POST',
        body: JSON.stringify({
          action: enable ? 'enable_destinations' : 'disable_destinations',
          destinationIds: selectedIds,
          applyToAll: selectedIds.length === 0,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Bulk update failed');
      notify('ok', json.message);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Bulk toggle failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleVerify = async (id: number) => {
    setBusyId(id);
    try {
      const res = await apiFetch(`/api/admin/telegram/destinations/${id}/verify`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Verification failed');
      notify('ok', `Verified connection (${json.destination?.botPermissionStatus || 'ok'}).`);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Verification failed');
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleTest = async (id: number) => {
    setBusyId(id);
    try {
      const res = await apiFetch(`/api/admin/telegram/destinations/${id}/test`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Test message failed');
      notify('ok', `Test message sent (ID #${json.telegramMessageId || 'ok'}).`);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Test send failed');
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleEnabled = async (d: TelegramDestinationDto) => {
    setBusyId(d.id);
    try {
      const res = await apiFetch('/api/admin/telegram/destinations', {
        method: 'POST',
        body: JSON.stringify({ ...d, enabled: !d.enabled }),
      });
      if (!res.ok) throw new Error('Failed to update status');
      notify('ok', `${d.name} ${d.enabled ? 'disabled' : 'enabled'}.`);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Toggle failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (d: TelegramDestinationDto) => {
    setBusyId(d.id);
    try {
      const res = await apiFetch(`/api/admin/telegram/destinations/${d.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      setSelectedIds((prev) => prev.filter((x) => x !== d.id));
      notify('ok', `Removed "${d.name}".`);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Delete failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
            Group &amp; Channel Management ({destinations.length} · Unlimited)
          </h3>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            Create unlimited Telegram channels, upload Excel coin lists per channel or in bulk, and control signals independently.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setExcelTargetIds(selectedIds);
              setShowExcelPanel((v) => !v);
            }}
            className="px-3 py-2 rounded-lg text-xs font-medium qb-subpanel hover:bg-slate-100 dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
            Upload Excel Coins
          </button>
          <button
            type="button"
            onClick={openNew}
            className="px-3.5 py-2 rounded-lg text-xs font-medium qb-btn-primary inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Channel
          </button>
        </div>
      </div>

      {/* Search + Multi-Channel Bulk Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={channelSearch}
            onChange={(e) => setChannelSearch(e.target.value)}
            placeholder="Search channel name, ID, or coin..."
            className="w-full pl-8 pr-3 py-2 rounded-lg qb-subpanel text-xs text-[#0F172A] dark:text-[#F8FAFC]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() =>
              setSelectedIds(
                selectedIds.length === destinations.length ? [] : destinations.map((d) => d.id)
              )
            }
            className="px-2.5 py-1.5 rounded-md qb-subpanel text-[11px] font-medium"
          >
            {selectedIds.length === destinations.length && destinations.length > 0
              ? 'Clear Selection'
              : `Select All (${destinations.length})`}
          </button>
          <button
            type="button"
            disabled={busyId === 'bulk' || destinations.length === 0}
            onClick={() => handleBulkToggleChannels(true)}
            className="px-2.5 py-1.5 rounded-md qb-badge-bull text-[11px] font-semibold inline-flex items-center gap-1"
          >
            <Power className="w-3 h-3" />
            {selectedIds.length > 0 ? `Enable (${selectedIds.length})` : 'Enable All'}
          </button>
          <button
            type="button"
            disabled={busyId === 'bulk' || destinations.length === 0}
            onClick={() => handleBulkToggleChannels(false)}
            className="px-2.5 py-1.5 rounded-md qb-badge-bear text-[11px] font-semibold inline-flex items-center gap-1"
          >
            <PowerOff className="w-3 h-3" />
            {selectedIds.length > 0 ? `Disable (${selectedIds.length})` : 'Disable All'}
          </button>
        </div>
      </div>

      {/* Excel Coin Upload Drawer */}
      {showExcelPanel && (
        <div className="rounded-xl qb-luxury-panel p-5 space-y-4 text-xs">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h4 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
                Upload Excel / CSV Coin List to Telegram Channel(s)
              </h4>
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                Put coins like BTC, ETH, SOL in column A (or a &ldquo;Symbol&rdquo; column). Selected coins will immediately display inside each target channel.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowExcelPanel(false)}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] text-[#64748B]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="font-medium text-[#475569] dark:text-[#94A3B8]">Update Mode</span>
              <select
                value={excelMode}
                onChange={(e) => setExcelMode(e.target.value as 'merge' | 'replace')}
                className="w-full px-3 py-2 rounded-lg qb-subpanel"
              >
                <option value="replace">Replace channel coin list</option>
                <option value="merge">Add / merge with existing coins</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-medium text-[#475569] dark:text-[#94A3B8]">Policy Type</span>
              <select
                value={excelPolicyMode}
                onChange={(e) => setExcelPolicyMode(e.target.value as 'allowlist' | 'denylist')}
                className="w-full px-3 py-2 rounded-lg qb-subpanel"
              >
                <option value="allowlist">Allowlist (Only send these coins)</option>
                <option value="denylist">Denylist (Block these coins)</option>
              </select>
            </label>
            <div className="space-y-1">
              <span className="font-medium text-[#475569] dark:text-[#94A3B8]">Sample Template</span>
              <button
                type="button"
                onClick={downloadSampleCoinsWorkbook}
                className="w-full px-3 py-2 rounded-lg qb-subpanel hover:bg-slate-100 dark:hover:bg-white/[0.06] inline-flex items-center justify-center gap-1.5 font-medium"
              >
                <Download className="w-3.5 h-3.5" />
                Download .xlsx Template
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="font-medium text-[#475569] dark:text-[#94A3B8]">
              Target Channels {excelTargetIds.length === 0 ? '(All channels)' : `(${excelTargetIds.length} selected)`}
            </div>
            <div className="flex flex-wrap gap-2 max-h-28 overflow-y-auto p-2 rounded-lg qb-subpanel">
              {destinations.map((d) => {
                const checked = excelTargetIds.includes(d.id);
                return (
                  <label key={d.id} className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-slate-200 dark:border-white/[0.1] cursor-pointer text-[11px]">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setExcelTargetIds((prev) =>
                          prev.includes(d.id) ? prev.filter((x) => x !== d.id) : [...prev, d.id]
                        )
                      }
                    />
                    <span>{d.name}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <input
              ref={excelInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleExcelUpload(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={busyId === 'bulk'}
              onClick={() => excelInputRef.current?.click()}
              className="px-4 py-2 rounded-lg qb-btn-primary font-semibold inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              {busyId === 'bulk' ? 'Importing...' : 'Choose Excel / CSV & Apply'}
            </button>
          </div>
        </div>
      )}

      {/* Clone Modal Card */}
      {cloneTarget && (
        <div className="rounded-xl qb-luxury-panel p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <div className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
              Clone &ldquo;{cloneTarget.name}&rdquo; (keeps all coins &amp; rules)
            </div>
            <button type="button" onClick={() => setCloneTarget(null)} className="text-[#64748B]">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={cloneName}
              onChange={(e) => setCloneName(e.target.value)}
              placeholder="New channel name"
              className="px-3 py-2 rounded-lg qb-subpanel"
            />
            <input
              value={cloneChatId}
              onChange={(e) => setCloneChatId(e.target.value)}
              placeholder="-1001234567890 or @new_channel"
              className="px-3 py-2 rounded-lg qb-subpanel font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCloneTarget(null)} className="px-3 py-1.5 rounded-lg qb-subpanel">
              Cancel
            </button>
            <button type="button" onClick={handleCloneSubmit} disabled={busyId === 'save'} className="px-3.5 py-1.5 rounded-lg qb-btn-primary font-semibold">
              Create Cloned Channel
            </button>
          </div>
        </div>
      )}

      {editing && (
        <div className="rounded-xl qb-luxury-panel p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
              {editing.id ? `Edit ${editing.name}` : 'Connect New Telegram Group / Channel'}
            </h4>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] text-[#64748B]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-[#475569] dark:text-[#94A3B8] font-medium">Destination Name</span>
              <input
                value={editing.name || ''}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                placeholder="Premium Signals Channel"
                className="w-full px-3 py-2 rounded-lg qb-subpanel text-[#0F172A] dark:text-[#F8FAFC]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#475569] dark:text-[#94A3B8] font-medium">Telegram Chat ID / @Handle</span>
              <input
                value={editing.chatId || ''}
                onChange={(e) => setEditing({ ...editing, chatId: e.target.value })}
                placeholder="-1001234567890 or @signals_channel"
                className="w-full px-3 py-2 rounded-lg qb-subpanel font-mono text-[#0F172A] dark:text-[#F8FAFC]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#475569] dark:text-[#94A3B8] font-medium">Type</span>
              <select
                value={editing.destinationType || 'channel'}
                onChange={(e) =>
                  setEditing({ ...editing, destinationType: e.target.value as TelegramDestinationType })
                }
                className="w-full px-3 py-2 rounded-lg qb-subpanel text-[#0F172A] dark:text-[#F8FAFC]"
              >
                <option value="channel">Channel</option>
                <option value="supergroup">Supergroup</option>
                <option value="group">Group</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div className="space-y-2">
              <div className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">Allowed Message Categories</div>
              <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto p-2 rounded-lg qb-subpanel">
                {TELEGRAM_CATEGORIES.map((cat) => (
                  <label key={cat.key} className="flex items-center gap-2 cursor-pointer text-[11px]">
                    <input
                      type="checkbox"
                      checked={(editing.allowedCategories || []).includes(cat.key)}
                      onChange={() =>
                        setEditing({
                          ...editing,
                          allowedCategories: toggleInArray(editing.allowedCategories || [], cat.key),
                        })
                      }
                    />
                    <span className="text-[#0F172A] dark:text-slate-200">{cat.label}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <div className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">
                Categories Requiring Explicit Approval
              </div>
              <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto p-2 rounded-lg qb-subpanel">
                {TELEGRAM_CATEGORIES.map((cat) => (
                  <label key={cat.key} className="flex items-center gap-2 cursor-pointer text-[11px]">
                    <input
                      type="checkbox"
                      checked={(editing.approvalRequiredCategories || []).includes(cat.key)}
                      onChange={() =>
                        setEditing({
                          ...editing,
                          approvalRequiredCategories: toggleInArray(
                            editing.approvalRequiredCategories || [],
                            cat.key
                          ),
                        })
                      }
                    />
                    <span className="text-[#0F172A] dark:text-slate-200">{cat.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-[#475569] dark:text-[#94A3B8] font-medium">Coin Policy</span>
              <select
                value={editing.coinPolicyMode || 'inherit'}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    coinPolicyMode: e.target.value as 'inherit' | 'allowlist' | 'denylist',
                  })
                }
                className="w-full px-3 py-2 rounded-lg qb-subpanel text-[#0F172A] dark:text-[#F8FAFC]"
              >
                <option value="inherit">Inherit Global Coin Controls</option>
                <option value="allowlist">Only Listed Coins (Allowlist)</option>
                <option value="denylist">Block Listed Coins (Denylist)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#475569] dark:text-[#94A3B8] font-medium">Allowed Coins (comma-sep)</span>
              <input
                value={allowedCoinsText}
                onChange={(e) => setAllowedCoinsText(e.target.value)}
                placeholder="BTC, ETH, SOL"
                className="w-full px-3 py-2 rounded-lg qb-subpanel font-mono text-[#0F172A] dark:text-[#F8FAFC]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#475569] dark:text-[#94A3B8] font-medium">Blocked Coins (comma-sep)</span>
              <input
                value={blockedCoinsText}
                onChange={(e) => setBlockedCoinsText(e.target.value)}
                placeholder="DOGE, PEPE"
                className="w-full px-3 py-2 rounded-lg qb-subpanel font-mono text-[#0F172A] dark:text-[#F8FAFC]"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-3.5 py-2 rounded-lg text-xs qb-subpanel text-[#475569] dark:text-[#94A3B8]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busyId === 'save'}
              onClick={handleSave}
              className="px-4 py-2 rounded-lg text-xs font-medium qb-btn-primary inline-flex items-center gap-1.5"
            >
              {busyId === 'save' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              Save Destination
            </button>
          </div>
        </div>
      )}

      {filteredDestinations.length === 0 ? (
        <div className="rounded-xl qb-panel p-8 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
          <Users className="w-7 h-7 mx-auto mb-2 opacity-60" />
          No matching Telegram channels found. Click <strong>Add Channel</strong> to create as many channels as you need.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filteredDestinations.map((d) => {
            const isSelected = selectedIds.includes(d.id);
            const activeCoins =
              d.coinPolicyMode === 'denylist' ? d.blockedCoins : d.allowedCoins;
            const expanded = expandedCoinsIds.includes(d.id);
            const shownCoins = expanded ? activeCoins : activeCoins.slice(0, 12);

            return (
              <div
                key={d.id}
                className={`rounded-xl qb-panel p-4 space-y-3 transition-colors ${
                  isSelected ? 'ring-1 ring-sky-400/60' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectId(d.id)}
                      className="mt-1 shrink-0"
                      aria-label={`Select ${d.name}`}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                          {d.name}
                        </span>
                        <span className="text-[10px] font-mono uppercase text-[#64748B] dark:text-[#94A3B8]">
                          {d.destinationType}
                        </span>
                        <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${d.enabled ? 'qb-badge-bull' : 'qb-badge-bear'}`}>
                          {d.enabled ? 'Enabled' : 'Disabled'}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-[#64748B] dark:text-[#94A3B8] mt-1">
                        {d.chatId} · Health: {d.connectionHealth} · Bot: {d.botPermissionStatus}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleEnabled(d)}
                    disabled={busyId === d.id}
                    className="px-2.5 py-1 rounded-md text-[11px] font-medium qb-subpanel text-[#0F172A] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] shrink-0"
                  >
                    {d.enabled ? 'Disable' : 'Enable'}
                  </button>
                </div>

                {/* Displayed Selected Coins inside this channel */}
                <div className="rounded-lg qb-subpanel p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium text-[#475569] dark:text-[#94A3B8]">
                      Coins ({d.coinPolicyMode}):{' '}
                      <strong className="text-[#0F172A] dark:text-[#F8FAFC]">
                        {activeCoins.length > 0 ? activeCoins.length : 'All Global'}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setExcelTargetIds([d.id]);
                        setShowExcelPanel(true);
                      }}
                      className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                    >
                      <FileSpreadsheet className="w-3 h-3" />
                      Upload Excel
                    </button>
                  </div>
                  {activeCoins.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
                      {shownCoins.map((sym) => (
                        <span
                          key={sym}
                          className={`px-1.5 py-0.5 rounded border ${
                            d.coinPolicyMode === 'denylist'
                              ? 'border-rose-500/30 text-rose-600 dark:text-rose-300 bg-rose-500/5'
                              : 'border-sky-500/25 text-sky-700 dark:text-sky-300 bg-sky-500/5'
                          }`}
                        >
                          {sym}
                        </span>
                      ))}
                      {activeCoins.length > 12 && (
                        <button
                          type="button"
                          onClick={() => toggleExpandCoins(d.id)}
                          className="text-sky-500 hover:underline px-1"
                        >
                          {expanded ? 'Show less' : `+${activeCoins.length - 12} more`}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] space-y-0.5">
                  <div>Last success: {d.lastSuccessAt ? formatTimestamp(d.lastSuccessAt) : 'Never'}</div>
                  {d.lastError && <div className="text-rose-600 dark:text-rose-400">Last error: {d.lastError}</div>}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#E2E8F0] dark:border-slate-400/[0.12]">
                  <button
                    type="button"
                    disabled={busyId === d.id}
                    onClick={() => handleVerify(d.id)}
                    className="px-2.5 py-1.5 rounded-md text-[11px] font-medium qb-subpanel hover:bg-slate-100 dark:hover:bg-white/[0.06] inline-flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                    Verify
                  </button>
                  <button
                    type="button"
                    disabled={busyId === d.id}
                    onClick={() => handleTest(d.id)}
                    className="px-2.5 py-1.5 rounded-md text-[11px] font-medium qb-subpanel hover:bg-slate-100 dark:hover:bg-white/[0.06] inline-flex items-center gap-1"
                  >
                    <Send className="w-3 h-3 text-blue-500" />
                    Send Test
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(d)}
                    className="px-2.5 py-1.5 rounded-md text-[11px] font-medium qb-subpanel hover:bg-slate-100 dark:hover:bg-white/[0.06] inline-flex items-center gap-1"
                  >
                    <Pencil className="w-3 h-3" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCloneTarget(d);
                      setCloneName(`${d.name} (Copy)`);
                      setCloneChatId('');
                    }}
                    className="px-2.5 py-1.5 rounded-md text-[11px] font-medium qb-subpanel hover:bg-slate-100 dark:hover:bg-white/[0.06] inline-flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" />
                    Clone
                  </button>
                  <button
                    type="button"
                    disabled={busyId === d.id}
                    onClick={() => handleDelete(d)}
                    className="ml-auto px-2.5 py-1.5 rounded-md text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const TradingNotificationsSection: React.FC<{
  settings: TelegramAutomationSettingsDto;
  apiFetch: ApiCallFn;
  onRefresh: () => Promise<void>;
  notify: (type: 'ok' | 'err', text: string) => void;
}> = ({ settings, apiFetch, onRefresh, notify }) => {
  const [busy, setBusy] = useState(false);

  const patchSettings = async (patch: Record<string, unknown>, msg: string) => {
    setBusy(true);
    try {
      const res = await apiFetch('/api/admin/telegram/settings', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error('Update failed');
      notify('ok', msg);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Failed to update event setting');
    } finally {
      setBusy(false);
    }
  };

  const cryptoOn = settings.eventEnabledMap.MARKET_CRYPTO !== false;
  const alphaOn = settings.eventEnabledMap.MARKET_ALPHA !== false;
  const stockOn = settings.eventEnabledMap.MARKET_STOCK !== false;

  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportSending, setReportSending] = useState(false);
  const [reportData, setReportData] = useState<{
    periodLabel: string;
    totalSignals: number;
    tp1Hits: number;
    tp2Hits: number;
    tp3Hits: number;
    slHits: number;
    activeSignals: number;
    tp1HitRatePct: number;
    slHitRatePct: number;
    avgPositivePct: number;
    avgNegativePct: number;
    grossSimulatedPct: number;
    netSimulatedPct: number;
    roundTripFeeAssumptionPct: number;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setReportBusy(true);
    apiFetch(`/api/admin/telegram/reports/summary?period=${reportPeriod}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!cancelled && json?.summary) setReportData(json.summary);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setReportBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiFetch, reportPeriod]);

  const sendReportNow = async () => {
    setReportSending(true);
    try {
      const res = await apiFetch('/api/admin/telegram/reports/send', {
        method: 'POST',
        body: JSON.stringify({ period: reportPeriod }),
      });
      const json = await res.json();
      if (!res.ok || !json?.ok) throw new Error(json?.error || 'Could not queue report');
      notify('ok', `Queued ${reportPeriod} performance report to ${json.queuedCount || 0} destination(s).`);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Report dispatch failed');
    } finally {
      setReportSending(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl qb-luxury-panel p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
            Auto-Publish Verified Quantitative Trade Events
          </div>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            Consumes verified events directly from the calibration &amp; paper execution engines. Does not fabricate signals or override SL/TP confirmation checks.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            patchSettings(
              { autoPublishVerifiedTradeEvents: !settings.autoPublishVerifiedTradeEvents },
              settings.autoPublishVerifiedTradeEvents
                ? 'Automated trade-event publishing disabled.'
                : 'Automated verified trade-event publishing enabled.'
            )
          }
          className={`px-4 py-2 rounded-lg text-xs font-bold border shadow-sm cursor-pointer transition-colors disabled:opacity-50 ${
            settings.autoPublishVerifiedTradeEvents
              ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-400'
              : 'bg-slate-200 hover:bg-slate-300 text-slate-900 border-slate-400 dark:bg-slate-700 dark:hover:bg-slate-600 dark:text-slate-100 dark:border-slate-500'
          }`}
        >
          {settings.autoPublishVerifiedTradeEvents ? 'ENABLED' : 'DISABLED'}
        </button>
      </div>

      <div className="rounded-xl qb-panel p-4 space-y-3">
        <div>
          <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
            Signal Markets (Crypto · Alpha · Stock)
          </div>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            Enable or turn off automated Telegram signals for Crypto, Alpha, or Stock separately.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(
            [
              { key: 'MARKET_CRYPTO', label: 'Crypto Signals', note: 'Spot & Bull/Bear Crypto radar calls', on: cryptoOn },
              { key: 'MARKET_ALPHA', label: 'Alpha Signals', note: 'Alpha Long radar & verified outcomes', on: alphaOn },
              { key: 'MARKET_STOCK', label: 'Stock Signals', note: 'US Stock radar & verified outcomes', on: stockOn },
            ] as const
          ).map((mkt) => (
            <div key={mkt.key} className="rounded-lg qb-subpanel p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">{mkt.label}</div>
                <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">{mkt.note}</div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  patchSettings(
                    { eventEnabledMap: { [mkt.key]: !mkt.on } },
                    `${mkt.label} ${mkt.on ? 'turned off' : 'enabled'}.`
                  )
                }
                className={`px-3.5 py-1.5 rounded-md text-xs font-mono font-bold border shadow-sm cursor-pointer shrink-0 transition-colors disabled:opacity-50 ${
                  mkt.on
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-400'
                    : 'bg-slate-200 hover:bg-slate-300 text-slate-900 border-slate-400 dark:bg-slate-700 dark:hover:bg-slate-600 dark:text-slate-100 dark:border-slate-500'
                }`}
              >
                {mkt.on ? 'ON' : 'OFF'}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Daily / Weekly / Monthly Performance Summary Reports */}
      <div className="rounded-xl qb-panel p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
              TP / SL Performance Summary Reports (Daily · Weekly · Monthly)
            </div>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Calculated live from recorded signal outcomes in the database. Never includes emails or internal operator metadata.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(['daily', 'weekly', 'monthly'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setReportPeriod(p)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize border transition-colors ${
                  reportPeriod === p
                    ? 'bg-sky-600 text-white border-sky-500'
                    : 'qb-subpanel text-[#475569] dark:text-[#CBD5E1] border-transparent hover:border-sky-400/40'
                }`}
              >
                {p}
              </button>
            ))}
            <button
              type="button"
              disabled={reportSending}
              onClick={() => void sendReportNow()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold qb-btn-primary disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              {reportSending ? 'Sending...' : 'Send Report Now'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(
            [
              { key: 'REPORT_DAILY', label: 'Daily Report (UTC 00:00)', note: 'Auto-send 24h TP/SL summary every day' },
              { key: 'REPORT_WEEKLY', label: 'Weekly Report (Mon UTC)', note: 'Auto-send 7-day summary every Monday' },
              { key: 'REPORT_MONTHLY', label: 'Monthly Report (1st UTC)', note: 'Auto-send 30-day summary on the 1st' },
            ] as const
          ).map((r) => {
            const on = Boolean(settings.eventEnabledMap[r.key]);
            return (
              <div key={r.key} className="rounded-lg qb-subpanel p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{r.label}</div>
                  <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">{r.note}</div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    patchSettings(
                      { eventEnabledMap: { [r.key]: !on } },
                      `${r.label} ${on ? 'turned off' : 'enabled'}.`
                    )
                  }
                  className={`px-3 py-1 rounded-md text-xs font-mono font-bold border shrink-0 transition-colors disabled:opacity-50 ${
                    on
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-400'
                      : 'bg-slate-200 hover:bg-slate-300 text-slate-900 border-slate-400 dark:bg-slate-700 dark:hover:bg-slate-600 dark:text-slate-100 dark:border-slate-500'
                  }`}
                >
                  {on ? 'ON' : 'OFF'}
                </button>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-xs font-mono tabular-nums">
          {reportBusy && !reportData ? (
            <div className="col-span-full text-[#64748B] dark:text-[#94A3B8] py-2">Calculating live performance metrics...</div>
          ) : reportData ? (
            <>
              <div className="rounded-lg qb-subpanel p-2.5">
                <div className="text-[10px] font-sans text-[#64748B] dark:text-[#94A3B8]">Total Signals</div>
                <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">{reportData.totalSignals}</div>
              </div>
              <div className="rounded-lg qb-subpanel p-2.5">
                <div className="text-[10px] font-sans text-[#64748B] dark:text-[#94A3B8]">TP1 / TP2 / TP3</div>
                <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  {reportData.tp1Hits} / {reportData.tp2Hits} / {reportData.tp3Hits}
                </div>
              </div>
              <div className="rounded-lg qb-subpanel p-2.5">
                <div className="text-[10px] font-sans text-[#64748B] dark:text-[#94A3B8]">SL Hits</div>
                <div className="text-sm font-bold text-rose-600 dark:text-rose-400">{reportData.slHits}</div>
              </div>
              <div className="rounded-lg qb-subpanel p-2.5">
                <div className="text-[10px] font-sans text-[#64748B] dark:text-[#94A3B8]">TP1 Hit Rate</div>
                <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400">{reportData.tp1HitRatePct.toFixed(1)}%</div>
              </div>
              <div className="rounded-lg qb-subpanel p-2.5">
                <div className="text-[10px] font-sans text-[#64748B] dark:text-[#94A3B8]">SL Hit Rate</div>
                <div className="text-sm font-bold text-rose-600 dark:text-rose-400">{reportData.slHitRatePct.toFixed(1)}%</div>
              </div>
              <div className="rounded-lg qb-subpanel p-2.5">
                <div className="text-[10px] font-sans text-[#64748B] dark:text-[#94A3B8]">Net Sim Sum</div>
                <div className={`text-sm font-bold ${reportData.netSimulatedPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {reportData.netSimulatedPct >= 0 ? '+' : ''}{reportData.netSimulatedPct.toFixed(2)}%
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <div className="rounded-xl qb-panel overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-slate-400/[0.12] flex items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
          <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
          Stop-loss events distinguish <strong>Price Touched</strong>, <strong>Order Submitted</strong>, <strong>Order Executed</strong>, and <strong>Confirmed Hit</strong>.
        </div>
        <div className="divide-y divide-[#E2E8F0] dark:divide-slate-400/[0.1]">
          {EVENT_ROWS.map((ev) => {
            const on = Boolean(settings.eventEnabledMap[ev.type]);
            return (
              <div key={ev.type} className="px-4 py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                      {ev.label}
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded qb-subpanel text-[#64748B] dark:text-[#94A3B8]">
                      {ev.group}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">{ev.note}</div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    patchSettings(
                      { eventEnabledMap: { [ev.type]: !on } },
                      `${ev.label} ${on ? 'disabled' : 'enabled'}.`
                    )
                  }
                  className={`px-3.5 py-1.5 rounded-md text-xs font-mono font-bold border shadow-sm cursor-pointer shrink-0 transition-colors disabled:opacity-50 ${
                    on
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-400'
                      : 'bg-slate-200 hover:bg-slate-300 text-slate-900 border-slate-400 dark:bg-slate-700 dark:hover:bg-slate-600 dark:text-slate-100 dark:border-slate-500'
                  }`}
                >
                  {on ? 'ON' : 'OFF'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const CoinControlsSection: React.FC<{
  rules: TelegramCoinRuleDto[];
  destinations: TelegramDestinationDto[];
  apiFetch: ApiCallFn;
  onRefresh: () => Promise<void>;
  notify: (type: 'ok' | 'err', text: string) => void;
}> = ({ rules, destinations, apiFetch, onRefresh, notify }) => {
  const [search, setSearch] = useState('');
  const [newSym, setNewSym] = useState('');
  const [busySym, setBusySym] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [selectedCoins, setSelectedCoins] = useState<string[]>([]);
  const [targetDestIds, setTargetDestIds] = useState<number[]>([]);
  const [excelMode, setExcelMode] = useState<'merge' | 'replace'>('replace');
  const [shariahFilter, setShariahFilter] = useState<'all' | ShariahStatus>('all');
  const excelRef = useRef<HTMLInputElement>(null);

  const filteredShariah = useMemo(
    () =>
      shariahFilter === 'all'
        ? SHARIAH_SCREENED_COINS
        : SHARIAH_SCREENED_COINS.filter((c) => c.status === shariahFilter),
    [shariahFilter]
  );

  const downloadShariahCsv = () => {
    const csv = buildShariahScreeningCsv();
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'qubrix-shariah-screening-25-coins.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  };

  const applyShariahCandidates = async () => {
    setBulkBusy(true);
    try {
      let added = 0;
      for (const sym of SHARIAH_CANDIDATE_SYMBOLS) {
        const res = await apiFetch('/api/admin/telegram/coins', {
          method: 'POST',
          body: JSON.stringify({
            symbol: sym,
            enabled: true,
            newSignalEnabled: true,
            tpEnabled: true,
            slEnabled: true,
            ...(targetDestIds.length > 0 ? { allowedDestinationIds: targetDestIds } : {}),
          }),
        });
        if (res.ok) added++;
      }
      notify(
        'ok',
        `Enabled ${added} Shariah-review candidate coin(s) in Telegram${targetDestIds.length > 0 ? ` for ${targetDestIds.length} channel(s)` : ''}.`
      );
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Failed to apply candidate coins');
    } finally {
      setBulkBusy(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toUpperCase();
    return q ? rules.filter((r) => r.symbol.toUpperCase().includes(q)) : rules;
  }, [rules, search]);

  const saveRule = async (patch: Partial<TelegramCoinRuleDto> & { symbol: string }) => {
    setBusySym(patch.symbol);
    try {
      const res = await apiFetch('/api/admin/telegram/coins', {
        method: 'POST',
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update coin rule');
      notify('ok', `Saved rule for ${patch.symbol}.`);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Coin update failed');
    } finally {
      setBusySym(null);
    }
  };

  const deleteCoin = async (symbol: string) => {
    setBusySym(symbol);
    try {
      const res = await apiFetch(`/api/admin/telegram/coins/${encodeURIComponent(symbol)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed to remove coin');
      setSelectedCoins((prev) => prev.filter((s) => s !== symbol));
      notify('ok', `Removed ${symbol}.`);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Delete failed');
    } finally {
      setBusySym(null);
    }
  };

  const runBulkAction = async (payload: Record<string, unknown>) => {
    setBulkBusy(true);
    try {
      const res = await apiFetch('/api/admin/telegram/coins/bulk-action', {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          destinationIds: targetDestIds,
          applyToAll: targetDestIds.length === 0,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Bulk action failed');
      notify('ok', json.message || 'Bulk update complete.');
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Bulk action failed');
    } finally {
      setBulkBusy(false);
    }
  };

  const addCoins = async () => {
    const syms = parseCoinListInput(newSym);
    if (syms.length === 0) return;
    await runBulkAction({ action: 'add_coins', symbols: syms });
    setNewSym('');
  };

  const handleImportExcel = async (file: File) => {
    setBulkBusy(true);
    try {
      const base64 = await fileToBase64(file);
      const res = await apiFetch('/api/admin/telegram/coins/import-excel', {
        method: 'POST',
        body: JSON.stringify({
          filename: file.name,
          base64,
          destinationIds: targetDestIds,
          applyToAll: targetDestIds.length === 0,
          mode: excelMode,
          policyMode: 'allowlist',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Import failed');
      notify(
        'ok',
        `Imported ${json.importedCount} coin(s) to ${json.updatedDestinationsCount} channel(s).`
      );
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Excel upload failed');
    } finally {
      setBulkBusy(false);
    }
  };

  const toggleBtn = (val: boolean, onClick: () => void, disabled: boolean) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`px-2.5 py-1 rounded text-[10px] font-mono font-semibold ${
        val ? 'qb-badge-bull' : 'qb-badge-bear'
      }`}
    >
      {val ? 'ON' : 'OFF'}
    </button>
  );

  return (
    <div className="space-y-4">
      {/* Master Bulk Controls & Excel Upload Bar */}
      <div className="rounded-xl qb-luxury-panel p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-semibold text-sm text-[#0F172A] dark:text-[#F8FAFC]">
              All-Coins Signal Switch &amp; Multi-Channel Excel Import
            </div>
            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              Turn signals ON/OFF for all coins at once, add/remove multiple symbols, or upload an Excel file to 1 or multiple channels simultaneously.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => runBulkAction({ action: 'all_on', symbols: selectedCoins })}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center gap-1.5"
            >
              <Power className="w-3.5 h-3.5" />
              {selectedCoins.length > 0 ? `Selected ON (${selectedCoins.length})` : 'Turn ALL Coins ON'}
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => runBulkAction({ action: 'all_off', symbols: selectedCoins })}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold inline-flex items-center gap-1.5"
            >
              <PowerOff className="w-3.5 h-3.5" />
              {selectedCoins.length > 0 ? `Selected OFF (${selectedCoins.length})` : 'Turn ALL Coins OFF'}
            </button>
            {selectedCoins.length > 0 && (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => {
                  void runBulkAction({ action: 'remove_coins', symbols: selectedCoins, deleteGlobally: true });
                  setSelectedCoins([]);
                }}
                className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-300 font-semibold inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove ({selectedCoins.length})
              </button>
            )}
          </div>
        </div>

        {/* Target Channels Multi-Selector */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-white/[0.08]">
          <span className="font-medium text-[#475569] dark:text-[#94A3B8]">Apply to channels:</span>
          <button
            type="button"
            onClick={() => setTargetDestIds([])}
            className={`px-2 py-1 rounded text-[11px] border ${
              targetDestIds.length === 0
                ? 'border-sky-400 bg-sky-500/15 text-sky-700 dark:text-sky-200 font-semibold'
                : 'border-slate-200 dark:border-white/[0.1] text-[#64748B]'
            }`}
          >
            All Channels ({destinations.length})
          </button>
          {destinations.map((d) => {
            const active = targetDestIds.includes(d.id);
            return (
              <button
                key={d.id}
                type="button"
                onClick={() =>
                  setTargetDestIds((prev) =>
                    prev.includes(d.id) ? prev.filter((x) => x !== d.id) : [...prev, d.id]
                  )
                }
                className={`px-2 py-1 rounded text-[11px] border ${
                  active
                    ? 'border-sky-400 bg-sky-500/15 text-sky-700 dark:text-sky-200 font-semibold'
                    : 'border-slate-200 dark:border-white/[0.1] text-[#64748B]'
                }`}
              >
                {d.name}
              </button>
            );
          })}
        </div>

        {/* Excel Upload Row */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <select
            value={excelMode}
            onChange={(e) => setExcelMode(e.target.value as 'merge' | 'replace')}
            className="px-2.5 py-1.5 rounded-lg qb-subpanel text-[11px]"
          >
            <option value="replace">Excel Mode: Replace Channel Coins</option>
            <option value="merge">Excel Mode: Merge / Append</option>
          </select>
          <input
            ref={excelRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportExcel(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={bulkBusy}
            onClick={() => excelRef.current?.click()}
            className="px-3 py-1.5 rounded-lg qb-btn-primary text-[11px] font-semibold inline-flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            {bulkBusy ? 'Uploading...' : 'Upload Excel / CSV Coins'}
          </button>
          <button
            type="button"
            onClick={downloadSampleCoinsWorkbook}
            className="px-3 py-1.5 rounded-lg qb-subpanel text-[11px] font-medium inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Sample Template
          </button>
        </div>
      </div>

      {/* Search + Add Coin(s) Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search coin (BTC, ETH, SOL...)"
            className="w-full pl-8 pr-3 py-2 rounded-lg qb-subpanel text-xs text-[#0F172A] dark:text-[#F8FAFC]"
          />
        </div>
        <div className="flex items-center gap-2">
          <input
            value={newSym}
            onChange={(e) => setNewSym(e.target.value)}
            placeholder="Add coins (e.g. DOGE, AVAX, SUI)"
            className="px-3 py-2 rounded-lg qb-subpanel text-xs font-mono text-[#0F172A] dark:text-[#F8FAFC] w-60"
          />
          <button
            type="button"
            disabled={bulkBusy}
            onClick={addCoins}
            className="px-3.5 py-2 rounded-lg text-xs font-medium qb-btn-primary inline-flex items-center gap-1 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Coin(s)
          </button>
        </div>
      </div>

      <div className="rounded-xl qb-panel overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E2E8F0] dark:border-slate-400/[0.12] bg-[#F8FAFC] dark:bg-[#0E1420] text-[10px] font-mono uppercase text-[#64748B] dark:text-[#94A3B8]">
            <tr>
              <th className="px-3 py-3 w-8">
                <input
                  type="checkbox"
                  checked={filtered.length > 0 && selectedCoins.length === filtered.length}
                  onChange={() =>
                    setSelectedCoins(
                      selectedCoins.length === filtered.length ? [] : filtered.map((r) => r.symbol)
                    )
                  }
                  aria-label="Select all coins"
                />
              </th>
              <th className="px-3 py-3">Coin</th>
              <th className="px-3 py-3 text-center">New Signal</th>
              <th className="px-3 py-3 text-center">TP Alerts</th>
              <th className="px-3 py-3 text-center">SL Alerts</th>
              <th className="px-3 py-3 text-center">Market Update</th>
              <th className="px-3 py-3 text-center">AI Note</th>
              <th className="px-3 py-3 text-center">Auto Publish</th>
              <th className="px-3 py-3">Min Qual / Cooldown</th>
              <th className="px-3 py-3">Destinations</th>
              <th className="px-3 py-3 text-right">Remove</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-400/[0.08]">
            {filtered.map((r) => {
              const checked = selectedCoins.includes(r.symbol);
              return (
                <tr key={r.symbol} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                  <td className="px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedCoins((prev) =>
                          prev.includes(r.symbol) ? prev.filter((s) => s !== r.symbol) : [...prev, r.symbol]
                        )
                      }
                      aria-label={`Select ${r.symbol}`}
                    />
                  </td>
                  <td className="px-3 py-2.5 font-display font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    <div className="flex items-center gap-1.5">
                      <Coins className="w-3.5 h-3.5 text-amber-500" />
                      {r.symbol}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    {toggleBtn(r.newSignalEnabled, () => saveRule({ ...r, newSignalEnabled: !r.newSignalEnabled }), busySym === r.symbol)}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    {toggleBtn(r.tpEnabled, () => saveRule({ ...r, tpEnabled: !r.tpEnabled }), busySym === r.symbol)}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    {toggleBtn(r.slEnabled, () => saveRule({ ...r, slEnabled: !r.slEnabled }), busySym === r.symbol)}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    {toggleBtn(r.marketUpdateEnabled, () => saveRule({ ...r, marketUpdateEnabled: !r.marketUpdateEnabled }), busySym === r.symbol)}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    {toggleBtn(r.aiCommentaryEnabled, () => saveRule({ ...r, aiCommentaryEnabled: !r.aiCommentaryEnabled }), busySym === r.symbol)}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    {toggleBtn(r.enabled, () => saveRule({ ...r, enabled: !r.enabled }), busySym === r.symbol)}
                  </td>
                  <td className="px-3 py-2.5 font-mono tabular-nums text-[11px] text-[#475569] dark:text-[#94A3B8]">
                    {r.minSignalQuality}% · {r.cooldownMin}m cd
                  </td>
                  <td className="px-3 py-2.5 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                    {r.allowedDestinationIds.length === 0
                      ? `All (${destinations.length})`
                      : `${r.allowedDestinationIds.length} selected`}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      disabled={busySym === r.symbol}
                      onClick={() => deleteCoin(r.symbol)}
                      className="p-1.5 rounded text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                      title={`Remove ${r.symbol}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Shariah / Halal Preliminary Screening Watchlist (25 Coins) */}
      <div className="rounded-xl qb-panel p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 max-w-2xl">
            <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
              Shariah Preliminary Screening Watchlist (25 Screened Coins)
            </div>
            <p className="text-[11px] text-amber-700 dark:text-amber-300/90 leading-relaxed">
              {SHARIAH_DISCLAIMER}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={downloadShariahCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium qb-subpanel hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download CSV
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void applyShariahCandidates()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold qb-btn-primary disabled:opacity-50 whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Apply 11 Candidates to Telegram
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs font-mono tabular-nums">
          <div className="rounded-lg qb-subpanel p-2.5">
            <div className="text-[10px] font-sans text-[#64748B] dark:text-[#94A3B8]">Total Entries</div>
            <div className="font-bold text-[#0F172A] dark:text-[#F8FAFC]">{SHARIAH_SUMMARY_TOTALS.totalEntries.toLocaleString()}</div>
          </div>
          <div className="rounded-lg qb-subpanel p-2.5">
            <div className="text-[10px] font-sans text-[#64748B] dark:text-[#94A3B8]">Unique Tickers</div>
            <div className="font-bold text-[#0F172A] dark:text-[#F8FAFC]">{SHARIAH_SUMMARY_TOTALS.uniqueTickers}</div>
          </div>
          <div className="rounded-lg qb-subpanel p-2.5">
            <div className="text-[10px] font-sans text-[#64748B] dark:text-[#94A3B8]">Candidates (Hits)</div>
            <div className="font-bold text-emerald-600 dark:text-emerald-400">
              {SHARIAH_SUMMARY_TOTALS.candidateCount} ({SHARIAH_SUMMARY_TOTALS.candidateOccurrences})
            </div>
          </div>
          <div className="rounded-lg qb-subpanel p-2.5">
            <div className="text-[10px] font-sans text-[#64748B] dark:text-[#94A3B8]">Under Review</div>
            <div className="font-bold text-amber-600 dark:text-amber-400">
              {SHARIAH_SUMMARY_TOTALS.reviewCount} ({SHARIAH_SUMMARY_TOTALS.reviewOccurrences})
            </div>
          </div>
          <div className="rounded-lg qb-subpanel p-2.5">
            <div className="text-[10px] font-sans text-[#64748B] dark:text-[#94A3B8]">Excluded</div>
            <div className="font-bold text-rose-600 dark:text-rose-400">
              {SHARIAH_SUMMARY_TOTALS.excludedCount} ({SHARIAH_SUMMARY_TOTALS.excludedOccurrences})
            </div>
          </div>
          <div className="rounded-lg qb-subpanel p-2.5">
            <div className="text-[10px] font-sans text-[#64748B] dark:text-[#94A3B8]">Insufficient Data</div>
            <div className="font-bold text-[#475569] dark:text-[#CBD5E1]">
              {SHARIAH_SUMMARY_TOTALS.insufficientCount} ({SHARIAH_SUMMARY_TOTALS.insufficientOccurrences.toLocaleString()})
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {(
            [
              { id: 'all', label: 'All 25' },
              { id: 'candidate', label: '11 Candidates' },
              { id: 'review', label: '8 Under Review' },
              { id: 'excluded', label: '6 Excluded' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setShariahFilter(f.id)}
              className={`px-3 py-1 rounded-md text-xs font-medium border ${
                shariahFilter === f.id
                  ? 'bg-sky-600 text-white border-sky-500'
                  : 'qb-subpanel text-[#475569] dark:text-[#CBD5E1] border-transparent'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto rounded-lg border border-[#E2E8F0] dark:border-slate-400/[0.12]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] dark:bg-[#0E1420] text-[10px] font-mono uppercase text-[#64748B] dark:text-[#94A3B8]">
              <tr>
                <th className="px-3 py-2">Rank</th>
                <th className="px-3 py-2">Ticker</th>
                <th className="px-3 py-2 text-right">Occurrences</th>
                <th className="px-3 py-2">Screening Status</th>
                <th className="px-3 py-2">Main Purpose</th>
                <th className="px-3 py-2">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-400/[0.08]">
              {filteredShariah.map((c) => (
                <tr key={c.symbol} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                  <td className="px-3 py-2 font-mono tabular-nums text-[#64748B]">#{c.rank}</td>
                  <td className="px-3 py-2 font-display font-bold text-[#0F172A] dark:text-[#F8FAFC]">{c.symbol}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{c.occurrences}</td>
                  <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap">
                    <span
                      className={
                        c.status === 'candidate'
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : c.status === 'review'
                          ? 'text-amber-600 dark:text-amber-400 font-semibold'
                          : 'text-rose-600 dark:text-rose-400 font-semibold'
                      }
                    >
                      {c.status === 'candidate'
                        ? 'Candidate (Not Certified)'
                        : c.status === 'review'
                        ? 'Under Review'
                        : 'Excluded'}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-[#475569] dark:text-[#CBD5E1]">{c.mainPurpose}</td>
                  <td className="px-3 py-2 text-[#64748B] dark:text-[#94A3B8]">{c.screeningNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
