import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Check,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import type { ErpAiAgentDTO } from '../../types/enterprise.ts';
import { erpRequest } from '../enterprise/erpApi.ts';

interface SheetColumnDef {
  key: string;
  label: string;
  type?: string;
}

interface SheetSummaryRow {
  id: number;
  companyId: number;
  assignedAgentId: number | null;
  title: string;
  sheetType: string;
  description: string;
  columnsJson: SheetColumnDef[];
  rowCount: number;
  aiCollectedCount: number;
  qualifiedCount: number;
  updatedAt: string;
}

interface SheetRowItem {
  id: number;
  sheetId: number;
  dataJson: Record<string, string>;
  status: string;
  source: string;
  sourceUrl: string;
  collectedByAgentName: string;
  confidence: string;
  notes: string;
  createdByEmail: string;
  createdAt: string;
}

interface SheetTemplateDef {
  label: string;
  description: string;
  columns: SheetColumnDef[];
}

export interface AiLeadSheetsPanelProps {
  companyId: number;
  agents: ErpAiAgentDTO[];
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
  onDataChanged?: () => void;
}

const CARD = 'rounded-xl qb-panel p-4 sm:p-5';
const INPUT =
  'w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100';
const BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white transition disabled:opacity-50';
const BTN_SEC =
  'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition disabled:opacity-50';

const STATUS_OPTS = ['new', 'qualified', 'contacted', 'verified', 'archived'] as const;

function parseSimpleCsv(text: string): Array<Record<string, string>> {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = splitLine(lines[0]);
  return lines.slice(1).map((line) => {
    const vals = splitLine(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      if (h) obj[h] = vals[i] ?? '';
    });
    return obj;
  });
}

function isSafeExternalUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function exportSheetCsv(sheet: SheetSummaryRow, rows: SheetRowItem[]) {
  const cols = sheet.columnsJson;
  const header = [...cols.map((c) => c.label), 'Status', 'Source', 'Confidence', 'Source URL', 'Notes'];
  const body = rows.map((r) => [
    ...cols.map((c) => r.dataJson?.[c.key] || ''),
    r.status,
    r.source,
    r.confidence,
    r.sourceUrl || '',
    r.notes || '',
  ]);
  const csv = [header, ...body]
    .map((line) => line.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sheet.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportSheetPdf(sheet: SheetSummaryRow, rows: SheetRowItem[]) {
  const cols = sheet.columnsJson;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(sheet.title, 36, 40);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Type: ${sheet.sheetType.toUpperCase()} | Rows: ${rows.length} | Exported: ${new Date().toLocaleString()}`, 36, 54);
  autoTable(doc, {
    startY: 66,
    head: [[...cols.map((c) => c.label), 'Status', 'Source']],
    body: rows.map((r) => [...cols.map((c) => r.dataJson?.[c.key] || ''), r.status, r.source]),
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 7.5, cellPadding: 4 },
  });
  doc.save(`${sheet.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pdf`);
}

export const AiLeadSheetsPanel: React.FC<AiLeadSheetsPanelProps> = ({
  companyId,
  agents,
  onNotify,
  onDataChanged,
}) => {
  const { getToken } = useAuth();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [sheets, setSheets] = useState<SheetSummaryRow[]>([]);
  const [templates, setTemplates] = useState<Record<string, SheetTemplateDef>>({});
  const [activeSheetId, setActiveSheetId] = useState<number | null>(null);
  const [rows, setRows] = useState<SheetRowItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');

  // Create new sheet
  const [showNewSheet, setShowNewSheet] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState('leads');
  const [newCustomCols, setNewCustomCols] = useState('');
  const [newAgentId, setNewAgentId] = useState('');

  // AI Collect bar
  const [collectAgentId, setCollectAgentId] = useState('');
  const [collectInstruction, setCollectInstruction] = useState('');
  const [collectUrl, setCollectUrl] = useState('');
  const [collectRawText, setCollectRawText] = useState('');
  const [collectBusy, setCollectBusy] = useState(false);
  const [lastCollectSummary, setLastCollectSummary] = useState<string | null>(null);

  // Manual Add Row
  const [showAddRow, setShowAddRow] = useState(false);
  const [manualData, setManualData] = useState<Record<string, string>>({});
  const [manualNotes, setManualNotes] = useState('');

  // Inline editing
  const [editingRowId, setEditingRowId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<Record<string, string>>({});
  const [editNotes, setEditNotes] = useState('');

  const activeSheet = useMemo(
    () => sheets.find((s) => s.id === activeSheetId) || sheets[0] || null,
    [sheets, activeSheetId]
  );

  const loadSheets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await erpRequest<{
        sheets: SheetSummaryRow[];
        templates: Record<string, SheetTemplateDef>;
      }>(getToken, companyId, '/sheets');
      setSheets(res.sheets);
      setTemplates(res.templates || {});
      if (res.sheets.length > 0 && !res.sheets.some((s) => s.id === activeSheetId)) {
        setActiveSheetId(res.sheets[0].id);
      }
      if (!collectAgentId && agents.length > 0) {
        setCollectAgentId(String(agents[0].id));
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load sheets', 'err');
    } finally {
      setLoading(false);
    }
  }, [getToken, companyId, activeSheetId, collectAgentId, agents, onNotify]);

  const loadRows = useCallback(
    async (sheetId: number) => {
      try {
        const res = await erpRequest<{ sheet: SheetSummaryRow; rows: SheetRowItem[] }>(
          getToken,
          companyId,
          `/sheets/${sheetId}/rows`
        );
        setRows(res.rows);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Failed to load rows', 'err');
      }
    },
    [getToken, companyId, onNotify]
  );

  useEffect(() => {
    loadSheets();
  }, [companyId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (activeSheet?.id) {
      loadRows(activeSheet.id);
    } else {
      setRows([]);
    }
  }, [activeSheet?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!collectAgentId && agents.length > 0) {
      setCollectAgentId(String(agents[0].id));
    }
  }, [agents, collectAgentId]);

  const handleCreateSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const customColumns =
        newType === 'custom'
          ? newCustomCols
              .split(',')
              .map((c) => c.trim())
              .filter(Boolean)
          : undefined;
      const res = await erpRequest<{ sheet: SheetSummaryRow }>(getToken, companyId, '/sheets', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle.trim(),
          sheetType: newType,
          assignedAgentId: newAgentId ? Number(newAgentId) : null,
          customColumns,
        }),
      });
      setNewTitle('');
      setNewCustomCols('');
      setShowNewSheet(false);
      onNotify(`Created sheet "${res.sheet.title}".`);
      await loadSheets();
      setActiveSheetId(res.sheet.id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not create sheet', 'err');
    }
  };

  const handleDeleteSheet = async (sheet: SheetSummaryRow) => {
    try {
      await erpRequest(getToken, companyId, `/sheets/${sheet.id}`, { method: 'DELETE' });
      onNotify(`Deleted "${sheet.title}".`);
      if (activeSheetId === sheet.id) setActiveSheetId(null);
      await loadSheets();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete sheet', 'err');
    }
  };

  const handleAiCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSheet) return;
    if (!collectInstruction.trim() && !collectRawText.trim() && !collectUrl.trim()) {
      onNotify('Enter instructions, paste notes/text, or add a website URL to collect.', 'err');
      return;
    }
    setCollectBusy(true);
    setLastCollectSummary(null);
    try {
      const res = await erpRequest<{
        rowsAdded: number;
        summary: string;
        agentName: string;
        model: string;
      }>(getToken, companyId, `/sheets/${activeSheet.id}/ai-collect`, {
        method: 'POST',
        body: JSON.stringify({
          agentId: collectAgentId ? Number(collectAgentId) : null,
          instruction: collectInstruction.trim(),
          sourceUrl: collectUrl.trim() || undefined,
          rawText: collectRawText.trim() || undefined,
        }),
      });
      setLastCollectSummary(`${res.agentName} (${res.model}) added ${res.rowsAdded} row(s): ${res.summary}`);
      setCollectRawText('');
      setCollectUrl('');
      onNotify(`AI added ${res.rowsAdded} row(s) to "${activeSheet.title}".`);
      await Promise.all([loadSheets(), loadRows(activeSheet.id)]);
      onDataChanged?.();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'AI collection failed', 'err');
    } finally {
      setCollectBusy(false);
    }
  };

  const handleAddManualRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSheet) return;
    try {
      await erpRequest(getToken, companyId, `/sheets/${activeSheet.id}/rows`, {
        method: 'POST',
        body: JSON.stringify({ data: manualData, notes: manualNotes }),
      });
      setManualData({});
      setManualNotes('');
      setShowAddRow(false);
      onNotify('Row added to sheet.');
      await Promise.all([loadSheets(), loadRows(activeSheet.id)]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add row', 'err');
    }
  };

  const handleStatusChange = async (rowId: number, status: string) => {
    try {
      await erpRequest(getToken, companyId, `/sheets/rows/${rowId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, status } : r)));
      loadSheets();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update status', 'err');
    }
  };

  const startEditRow = (row: SheetRowItem) => {
    setEditingRowId(row.id);
    setEditDraft({ ...(row.dataJson || {}) });
    setEditNotes(row.notes || '');
  };

  const saveEditRow = async (rowId: number) => {
    try {
      const res = await erpRequest<{ row: SheetRowItem }>(getToken, companyId, `/sheets/rows/${rowId}`, {
        method: 'PATCH',
        body: JSON.stringify({ data: editDraft, notes: editNotes }),
      });
      setRows((prev) => prev.map((r) => (r.id === rowId ? res.row : r)));
      setEditingRowId(null);
      onNotify('Row saved.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save row', 'err');
    }
  };

  const handleDeleteRow = async (rowId: number) => {
    if (!activeSheet) return;
    try {
      await erpRequest(getToken, companyId, `/sheets/rows/${rowId}`, { method: 'DELETE' });
      setRows((prev) => prev.filter((r) => r.id !== rowId));
      loadSheets();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete row', 'err');
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeSheet) return;
    try {
      const text = await file.text();
      const parsed = parseSimpleCsv(text);
      if (parsed.length === 0) {
        onNotify('CSV must include a header row and at least one data row.', 'err');
        return;
      }
      const res = await erpRequest<{ importedCount: number }>(
        getToken,
        companyId,
        `/sheets/${activeSheet.id}/import-csv`,
        {
          method: 'POST',
          body: JSON.stringify({ rows: parsed }),
        }
      );
      onNotify(`Imported ${res.importedCount} row(s) from CSV.`);
      await Promise.all([loadSheets(), loadRows(activeSheet.id)]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'CSV import failed', 'err');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (sourceFilter !== 'all' && r.source !== sourceFilter) return false;
      if (!q) return true;
      const hay = [
        ...Object.values(r.dataJson || {}),
        r.notes || '',
        r.collectedByAgentName || '',
        r.sourceUrl || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [rows, search, statusFilter, sourceFilter]);

  return (
    <div className="space-y-4">
      {/* Header & Sheet Tabs */}
      <section className={`${CARD} space-y-3`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-slate-50">
              <Table2 className="w-4 h-4 text-cyan-500" /> AI Lead &amp; Data Collection Sheets
            </h3>
            <p className="text-[11px] text-slate-500">
              Give your AI employees structured spreadsheets for leads, outreach, competitors, vendors, or custom research — tell them what to collect and rows populate automatically.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setShowNewSheet((v) => !v)} className={BTN}>
              <Plus className="w-3.5 h-3.5" /> New Sheet
            </button>
            <button type="button" onClick={loadSheets} className={BTN_SEC} title="Refresh">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Create Sheet Form */}
        {showNewSheet && (
          <form
            onSubmit={handleCreateSheet}
            className="rounded-lg border border-cyan-500/30 bg-cyan-500/[0.04] p-3 grid sm:grid-cols-4 gap-2"
          >
            <input
              className={INPUT}
              placeholder="Sheet name (e.g. Dubai Agency Leads)"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              required
            />
            <select
              className={INPUT}
              value={newType}
              onChange={(e) => setNewType(e.target.value)}
            >
              {Object.entries(templates).map(([k, t]) => (
                <option key={k} value={k}>
                  Template: {t.label}
                </option>
              ))}
              <option value="custom">Custom Columns</option>
            </select>
            <select
              className={INPUT}
              value={newAgentId}
              onChange={(e) => setNewAgentId(e.target.value)}
            >
              <option value="">Any AI Employee</option>
              {agents.map((ag) => (
                <option key={ag.id} value={ag.id}>
                  {ag.code} — {ag.name}
                </option>
              ))}
            </select>
            <button type="submit" className={`${BTN} justify-center`}>
              Create Sheet
            </button>
            {newType === 'custom' && (
              <input
                className={`${INPUT} sm:col-span-4`}
                placeholder="Comma-separated columns (e.g. Brand, Contact Email, Budget, Country, Notes)"
                value={newCustomCols}
                onChange={(e) => setNewCustomCols(e.target.value)}
                required
              />
            )}
          </form>
        )}

        {/* Sheet Selector Strip */}
        <div className="flex flex-wrap gap-2">
          {sheets.map((s) => {
            const isSel = activeSheet?.id === s.id;
            return (
              <div
                key={s.id}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs transition ${
                  isSel
                    ? 'border-cyan-500 bg-cyan-500/15 text-slate-900 dark:text-slate-50 font-semibold'
                    : 'border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03] text-slate-700 dark:text-slate-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveSheetId(s.id)}
                  className="text-left flex items-center gap-2"
                >
                  <span>{s.title}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-200 dark:bg-white/[0.1] tabular-nums">
                    {s.rowCount}
                  </span>
                  {s.aiCollectedCount > 0 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 tabular-nums">
                      {s.aiCollectedCount} AI
                    </span>
                  )}
                </button>
                {sheets.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteSheet(s)}
                    className="text-slate-400 hover:text-rose-500 transition"
                    title="Delete sheet"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {activeSheet && (
        <>
          {/* AI Collect & Auto-Fill Card */}
          <form
            onSubmit={handleAiCollect}
            className={`${CARD} border border-emerald-500/30 space-y-3`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wide flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                  <Sparkles className="w-3.5 h-3.5" /> Tell AI Employee to Collect &amp; Fill This Sheet
                </h4>
                <p className="text-[11px] text-slate-500">
                  Paste raw text, emails, notes, directories, or a public webpage URL. The AI extracts real details strictly into the columns of <strong>{activeSheet.title}</strong> without inventing fake contacts.
                </p>
              </div>
              <select
                className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                value={collectAgentId}
                onChange={(e) => setCollectAgentId(e.target.value)}
              >
                {agents.length === 0 && <option value="">AI Research Employee</option>}
                {agents.map((ag) => (
                  <option key={ag.id} value={ag.id}>
                    {ag.code} — {ag.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid md:grid-cols-2 gap-2">
              <input
                className={INPUT}
                placeholder="Instruction (e.g. Collect all company names, contacts, emails & next actions)"
                value={collectInstruction}
                onChange={(e) => setCollectInstruction(e.target.value)}
              />
              <input
                className={INPUT}
                placeholder="Optional public website URL (e.g. https://company.com/contact)"
                value={collectUrl}
                onChange={(e) => setCollectUrl(e.target.value)}
              />
            </div>

            <textarea
              rows={3}
              className={INPUT}
              placeholder="Paste raw leads, notes, messages, LinkedIn bios, competitor details, or email signatures here..."
              value={collectRawText}
              onChange={(e) => setCollectRawText(e.target.value)}
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10.5px] text-slate-500">
                Columns: {activeSheet.columnsJson.map((c) => c.label).join(' · ')}
              </span>
              <button
                type="submit"
                disabled={collectBusy}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition disabled:opacity-50"
              >
                <Sparkles className={`w-3.5 h-3.5 ${collectBusy ? 'animate-spin' : ''}`} />
                {collectBusy ? 'Collecting & Saving…' : 'AI Collect & Add Rows'}
              </button>
            </div>

            {lastCollectSummary && (
              <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 text-[11.5px] text-emerald-800 dark:text-emerald-200">
                {lastCollectSummary}
              </div>
            )}
          </form>

          {/* Table Toolbar */}
          <section className={`${CARD} space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                <div className="relative flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    className={`${INPUT} pl-8`}
                    placeholder="Search rows..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <select
                  className="px-2.5 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="all">All Status</option>
                  {STATUS_OPTS.map((st) => (
                    <option key={st} value={st} className="capitalize">
                      {st}
                    </option>
                  ))}
                </select>
                <select
                  className="px-2.5 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                >
                  <option value="all">All Sources</option>
                  <option value="ai_collected">AI Collected</option>
                  <option value="manual">Manual</option>
                  <option value="csv_import">CSV Import</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowAddRow((v) => !v)}
                  className={BTN}
                >
                  <Plus className="w-3.5 h-3.5" /> Add Row
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={handleCsvUpload}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className={BTN_SEC}
                >
                  <Upload className="w-3.5 h-3.5" /> Import CSV
                </button>
                <button
                  type="button"
                  disabled={filteredRows.length === 0}
                  onClick={() => exportSheetCsv(activeSheet, filteredRows)}
                  className={BTN_SEC}
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
                <button
                  type="button"
                  disabled={filteredRows.length === 0}
                  onClick={() => exportSheetPdf(activeSheet, filteredRows)}
                  className={BTN_SEC}
                >
                  <Download className="w-3.5 h-3.5" /> PDF
                </button>
              </div>
            </div>

            {/* Manual Add Row Form */}
            {showAddRow && (
              <form
                onSubmit={handleAddManualRow}
                className="rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-white/[0.02] p-3 grid sm:grid-cols-3 lg:grid-cols-4 gap-2"
              >
                {activeSheet.columnsJson.map((col) => (
                  <input
                    key={col.key}
                    className={INPUT}
                    placeholder={col.label}
                    value={manualData[col.key] || ''}
                    onChange={(e) =>
                      setManualData((prev) => ({ ...prev, [col.key]: e.target.value }))
                    }
                  />
                ))}
                <input
                  className={INPUT}
                  placeholder="Notes"
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                />
                <div className="flex items-center gap-2">
                  <button type="submit" className={BTN}>
                    Save Row
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddRow(false)}
                    className={BTN_SEC}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {/* Spreadsheet Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
                    {activeSheet.columnsJson.map((col) => (
                      <th key={col.key} className="py-2 pr-3 whitespace-nowrap">
                        {col.label}
                      </th>
                    ))}
                    <th className="py-2 pr-3 whitespace-nowrap">Status</th>
                    <th className="py-2 pr-3 whitespace-nowrap">Source</th>
                    <th className="py-2 pr-3 whitespace-nowrap">Notes</th>
                    <th className="py-2 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.length === 0 && (
                    <tr>
                      <td
                        colSpan={activeSheet.columnsJson.length + 4}
                        className="py-8 text-center text-slate-500"
                      >
                        No rows yet. Paste text or a URL in the AI collector above, import a CSV, or click Add Row.
                      </td>
                    </tr>
                  )}
                  {filteredRows.map((row) => {
                    const isEditing = editingRowId === row.id;
                    return (
                      <tr
                        key={row.id}
                        className="border-b border-slate-100 dark:border-white/[0.05] align-top"
                      >
                        {activeSheet.columnsJson.map((col) => {
                          const val = isEditing
                            ? editDraft[col.key] || ''
                            : row.dataJson?.[col.key] || '';
                          return (
                            <td key={col.key} className="py-2 pr-3 min-w-[110px] max-w-[220px]">
                              {isEditing ? (
                                <input
                                  className="w-full px-2 py-1 text-[11px] rounded bg-slate-50 dark:bg-[#06090F] border border-cyan-500/40"
                                  value={val}
                                  onChange={(e) =>
                                    setEditDraft((prev) => ({ ...prev, [col.key]: e.target.value }))
                                  }
                                />
                              ) : col.type === 'url' && val && isSafeExternalUrl(val) ? (
                                <a
                                  href={val}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-cyan-600 dark:text-cyan-400 hover:underline break-all"
                                >
                                  {val.replace(/^https?:\/\//i, '').slice(0, 28)}
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </a>
                              ) : (
                                <span className="text-slate-800 dark:text-slate-200 break-words">
                                  {val || '—'}
                                </span>
                              )}
                            </td>
                          );
                        })}
                        <td className="py-2 pr-3 whitespace-nowrap">
                          <select
                            className="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#06090F] capitalize"
                            value={row.status}
                            onChange={(e) => handleStatusChange(row.id, e.target.value)}
                          >
                            {STATUS_OPTS.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap">
                          <div className="flex flex-col gap-0.5">
                            <span
                              className={`inline-flex w-fit px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                row.source === 'ai_collected'
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : row.source === 'csv_import'
                                  ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                                  : 'bg-slate-200 dark:bg-white/[0.1] text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {row.source === 'ai_collected'
                                ? 'AI Collected'
                                : row.source === 'csv_import'
                                ? 'CSV'
                                : 'Manual'}
                            </span>
                            {row.confidence === 'needs_verification' && (
                              <span className="text-[9.5px] text-amber-600 dark:text-amber-400">
                                Needs verification
                              </span>
                            )}
                            {row.collectedByAgentName && (
                              <span className="text-[9.5px] text-slate-500 truncate max-w-[110px]">
                                {row.collectedByAgentName}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 pr-3 min-w-[130px] max-w-[240px]">
                          {isEditing ? (
                            <input
                              className="w-full px-2 py-1 text-[11px] rounded bg-slate-50 dark:bg-[#06090F] border border-cyan-500/40"
                              value={editNotes}
                              onChange={(e) => setEditNotes(e.target.value)}
                            />
                          ) : (
                            <span className="text-[11px] text-slate-500 break-words">
                              {row.notes || '—'}
                            </span>
                          )}
                        </td>
                        <td className="py-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => saveEditRow(row.id)}
                                  className="p-1 rounded bg-emerald-600 text-white"
                                  title="Save"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingRowId(null)}
                                  className="p-1 rounded border border-slate-300 dark:border-white/[0.15]"
                                  title="Cancel"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => startEditRow(row)}
                                  className="p-1 rounded text-slate-500 hover:text-cyan-500"
                                  title="Edit row"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRow(row.id)}
                                  className="p-1 rounded text-slate-500 hover:text-rose-500"
                                  title="Delete row"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
