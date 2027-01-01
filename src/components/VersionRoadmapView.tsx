import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  CheckSquare,
  Compass,
  Cpu,
  Download,
  Edit3,
  GitBranch,
  Layers,
  ListChecks,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { MlCalibrationSnapshot, VersionNoteRecord, VersionSummaryMetrics } from '../types/quant.ts';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useAccessControl } from '../context/AccessControlContext.tsx';
import {
  buildPendingChecklistMetrics,
  buildVersionChangelogMarkdown,
  computeVersionSummary,
  suggestNextVersionTag,
} from '../utils/versionCounter.ts';

interface VersionsResponse {
  engineVersion: string;
  versionSummary?: VersionSummaryMetrics;
  calibration: MlCalibrationSnapshot;
  notes: VersionNoteRecord[];
}

const STATUS_META: Record<string, { label: string; textClass: string }> = {
  idea: {
    label: 'Future Concept',
    textClass: 'text-amber-600 dark:text-amber-300',
  },
  planned: {
    label: 'Planned Launch',
    textClass: 'text-sky-600 dark:text-sky-300',
  },
  in_progress: {
    label: 'In Progress',
    textClass: 'text-indigo-600 dark:text-indigo-300',
  },
  shipped: {
    label: 'Shipped',
    textClass: 'text-emerald-600 dark:text-emerald-400',
  },
};

const PRIORITY_COLORS: Record<string, string> = {
  critical: 'text-rose-600 dark:text-rose-300',
  high: 'text-amber-600 dark:text-amber-300',
  medium: 'text-sky-600 dark:text-sky-300',
  low: 'text-slate-500 dark:text-slate-400',
};

const PIPELINE_CAPABILITIES = [
  {
    name: '6-Model Crypto Quant + TCN-Seq & Lead-Lag',
    detail:
      'Ensembles Holt-Winters, Ridge, Quantile Reg, GARCH, k-NN, and TCN-Seq with BTC/ETH Lead-Lag Spillover, Liquidation Term Structure & Isotonic PAVA calibration.',
  },
  {
    name: 'VPVR (POC / VAH / VAL) & Execution Guardrails',
    detail:
      'Computes 28-bin Volume-by-Price profile for TP1/SL snapping and applies VPIN fakeout / funding crowding / HMM regime filters before broadcasting.',
  },
  {
    name: 'Programmatic Social Image Studio & Share Cards',
    detail:
      'Renders edge-to-edge Canvas PNG/WebP and parity Vector SVG across 16:9, 1:1, 4:5, 9:16 & OG banners synced directly to live feeds and Goal Accuracy.',
  },
  {
    name: 'US Equities, Options Flow & Session ML',
    detail:
      'Scores US stocks & ETFs using SPY + Sector ETF beta, Overnight Gap x RVOL, ATM Options IV / Max Pain / GEX walls & PEAD drift.',
  },
  {
    name: 'University & Club CRM + RBAC + Support Desk',
    detail:
      'Full partnership lifecycle, tiers, merchandise/shipping, employee RBAC role matrix, and department-routed company messaging.',
  },
  {
    name: 'Zero-Data-Loss Release & Rollback Engine',
    detail:
      'Stages ZIP/inline upgrades with SHA-256 checksums, SQL safety validation, dry-run verification, automatic backups & 1-click sandboxed rollback.',
  },
];

function notifySidebarVersionUpdate(summary: VersionSummaryMetrics) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('qubrix-version-updated', { detail: summary }));
}

export function VersionRoadmapView() {
  const { getToken } = useAuth();
  const { isAdmin } = useAccessControl();
  const [engineVersion, setEngineVersion] = useState('v3.8.05');
  const [calibration, setCalibration] = useState<MlCalibrationSnapshot | null>(null);
  const [notes, setNotes] = useState<VersionNoteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [retraining, setRetraining] = useState(false);
  const [filterTab, setFilterTab] = useState<'all' | 'roadmap' | 'shipped'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Add new note form state
  const [composerOpen, setComposerOpen] = useState(false);
  const [savingNew, setSavingNew] = useState(false);
  const [tagManuallyEdited, setTagManuallyEdited] = useState(false);
  const [newForm, setNewForm] = useState({
    versionTag: 'v3.8.06-plan',
    title: '',
    category: 'Platform & Admin',
    status: 'planned',
    impactPriority: 'high',
    accuracyImpact: '',
    notes: '',
  });

  // Inline edit state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState({
    versionTag: '',
    title: '',
    category: '',
    status: 'idea',
    impactPriority: 'high',
    accuracyImpact: '',
    notes: '',
  });

  // Pending Updates Checklist state
  const [checklistStatus, setChecklistStatus] = useState<'all_pending' | 'in_progress' | 'planned' | 'idea' | 'shipped'>('all_pending');
  const [checklistPriority, setChecklistPriority] = useState<'all' | 'critical' | 'high' | 'medium' | 'low'>('all');
  const [checklistCategory, setChecklistCategory] = useState<string>('all');
  const [checklistIncludeDone, setChecklistIncludeDone] = useState(false);
  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  const [quickTaskPriority, setQuickTaskPriority] = useState<'critical' | 'high' | 'medium' | 'low'>('high');
  const [quickTaskStatus, setQuickTaskStatus] = useState<'planned' | 'in_progress'>('planned');
  const [quickTaskCategory, setQuickTaskCategory] = useState('Platform & Admin');
  const [quickAdding, setQuickAdding] = useState(false);
  const [selectedPendingIds, setSelectedPendingIds] = useState<number[]>([]);
  const [batchShipping, setBatchShipping] = useState(false);

  const versionSummary = useMemo(
    () => computeVersionSummary(notes, engineVersion),
    [notes, engineVersion]
  );

  const pendingChecklist = useMemo(
    () =>
      buildPendingChecklistMetrics(notes, {
        includeCompleted: checklistIncludeDone,
        statusFilter: checklistStatus,
        priorityFilter: checklistPriority,
        categoryFilter: checklistCategory,
      }),
    [notes, checklistIncludeDone, checklistStatus, checklistPriority, checklistCategory]
  );

  useEffect(() => {
    if (notes.length > 0) {
      notifySidebarVersionUpdate(versionSummary);
    }
  }, [notes.length, versionSummary]);

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const token = await getToken();
        const res = await siteFetch('/api/versions', {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as VersionsResponse;
        const loadedNotes = Array.isArray(json.notes) ? json.notes : [];
        setEngineVersion(json.engineVersion || 'v3.8.05');
        setCalibration(json.calibration);
        setNotes(loadedNotes);
      } catch (err) {
        setFeedback({
          type: 'err',
          msg: err instanceof Error ? err.message : 'Unable to load version roadmap.',
        });
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [getToken]
  );

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const openComposerForStatus = (status: 'shipped' | 'planned' | 'idea' = 'planned') => {
    const suggested = suggestNextVersionTag(notes, status);
    setTagManuallyEdited(false);
    setNewForm((prev) => ({
      ...prev,
      status,
      versionTag: suggested,
    }));
    setComposerOpen(true);
  };

  const handleRetrainCalibration = async () => {
    setRetraining(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/ml/calibration/retrain', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      if (json.calibration) setCalibration(json.calibration);
      setFeedback({
        type: 'ok',
        msg: `Closed-loop calibration updated on ${json.calibration?.sampleCount ?? 0} graded records.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Failed to retrain calibration.',
      });
    } finally {
      setRetraining(false);
    }
  };

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newForm.title.trim() || !newForm.notes.trim()) {
      setFeedback({ type: 'err', msg: 'Please fill in both Title and Upgrade Notes.' });
      return;
    }
    setSavingNew(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/versions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(newForm),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      const created = json as VersionNoteRecord;
      const nextNotes = [created, ...notes];
      setNotes(nextNotes);
      const nextSummary = computeVersionSummary(nextNotes, versionSummary.currentVersion);
      notifySidebarVersionUpdate(nextSummary);
      setTagManuallyEdited(false);
      setNewForm({
        versionTag: suggestNextVersionTag(nextNotes, 'planned'),
        title: '',
        category: 'Platform & Admin',
        status: 'planned',
        impactPriority: 'high',
        accuracyImpact: '',
        notes: '',
      });
      setComposerOpen(false);
      setFeedback({
        type: 'ok',
        msg:
          created.status === 'shipped'
            ? `Logged ${nextSummary.currentVersion} (${nextSummary.shippedCount} total shipped upgrades).`
            : `Saved ${created.versionTag} to Future Plans roadmap.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Could not create note.',
      });
    } finally {
      setSavingNew(false);
    }
  };

  const handleQuickAddPending = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = quickTaskTitle.trim();
    if (!cleanTitle) return;
    setQuickAdding(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/versions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          versionTag: suggestNextVersionTag(notes, quickTaskStatus),
          title: cleanTitle,
          category: quickTaskCategory,
          status: quickTaskStatus,
          impactPriority: quickTaskPriority,
          accuracyImpact: 'Tracked in Pending Updates Checklist',
          notes: `Pending roadmap update item added via checklist (${quickTaskPriority.toUpperCase()} priority).`,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      const created = json as VersionNoteRecord;
      const nextNotes = [created, ...notes];
      setNotes(nextNotes);
      notifySidebarVersionUpdate(computeVersionSummary(nextNotes, versionSummary.currentVersion));
      setQuickTaskTitle('');
      setFeedback({ type: 'ok', msg: `Added "${created.title}" to Pending Updates Checklist.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Unable to add pending task.',
      });
    } finally {
      setQuickAdding(false);
    }
  };

  const handleStatusChange = async (id: number, status: string) => {
    try {
      const token = await getToken();
      const targetNote = notes.find((n) => n.id === id);
      const patchPayload: { status: string; versionTag?: string } = { status };
      // When promoting a future plan (-plan / -idea / -next) directly to Shipped, assign next rolled version
      if (
        status === 'shipped' &&
        targetNote &&
        /-(plan|idea|next|launch)$/i.test(targetNote.versionTag)
      ) {
        patchPayload.versionTag = suggestNextVersionTag(notes, 'shipped');
      }

      const res = await siteFetch(`/api/versions/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(patchPayload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const updated = (await res.json()) as VersionNoteRecord;
      const nextNotes = notes.map((n) => (n.id === id ? updated : n));
      setNotes(nextNotes);
      const nextSummary = computeVersionSummary(nextNotes, versionSummary.currentVersion);
      notifySidebarVersionUpdate(nextSummary);
      if (status === 'shipped') {
        setFeedback({
          type: 'ok',
          msg: `Promoted "${updated.title}" to Shipped — Active Version is now ${nextSummary.currentVersion}.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Status update failed.',
      });
    }
  };

  const startEditing = (note: VersionNoteRecord) => {
    setEditingId(note.id);
    setEditForm({
      versionTag: note.versionTag,
      title: note.title,
      category: note.category,
      status: note.status,
      impactPriority: note.impactPriority,
      accuracyImpact: note.accuracyImpact,
      notes: note.notes,
    });
  };

  const handleSaveEdit = async (id: number) => {
    if (!editForm.title.trim() || !editForm.notes.trim()) {
      setFeedback({ type: 'err', msg: 'Title and notes cannot be empty.' });
      return;
    }
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/versions/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(editForm),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      const nextNotes = notes.map((n) => (n.id === id ? (json as VersionNoteRecord) : n));
      setNotes(nextNotes);
      notifySidebarVersionUpdate(computeVersionSummary(nextNotes, versionSummary.currentVersion));
      setEditingId(null);
      setFeedback({ type: 'ok', msg: 'Updated version note.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Failed to save changes.',
      });
    }
  };

  const handleDeleteNote = async (id: number) => {
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/versions/${id}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const nextNotes = notes.filter((n) => n.id !== id);
      setNotes(nextNotes);
      notifySidebarVersionUpdate(computeVersionSummary(nextNotes, versionSummary.currentVersion));
      setFeedback({ type: 'ok', msg: 'Deleted note.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Failed to delete note.',
      });
    }
  };

  const handleToggleSelectPending = (id: number) => {
    setSelectedPendingIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBatchShipSelected = async () => {
    if (selectedPendingIds.length === 0) return;
    setBatchShipping(true);
    setFeedback(null);
    try {
      const token = await getToken();
      let workingNotes = [...notes];
      for (const id of selectedPendingIds) {
        const target = workingNotes.find((n) => n.id === id);
        if (!target || target.status === 'shipped') continue;
        const patchPayload: { status: string; versionTag?: string } = { status: 'shipped' };
        if (/-(plan|idea|next|launch)$/i.test(target.versionTag)) {
          patchPayload.versionTag = suggestNextVersionTag(workingNotes, 'shipped');
        }
        const res = await siteFetch(`/api/versions/${id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(patchPayload),
        });
        if (res.ok) {
          const updated = (await res.json()) as VersionNoteRecord;
          workingNotes = workingNotes.map((n) => (n.id === id ? updated : n));
        }
      }
      setNotes(workingNotes);
      const nextSummary = computeVersionSummary(workingNotes, versionSummary.currentVersion);
      notifySidebarVersionUpdate(nextSummary);
      setSelectedPendingIds([]);
      setFeedback({
        type: 'ok',
        msg: `Shipped batch updates — Active Version is now ${nextSummary.currentVersion}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Batch promotion failed.',
      });
    } finally {
      setBatchShipping(false);
    }
  };

  const handleDownloadChangelog = (format: 'md' | 'json') => {
    const content =
      format === 'md'
        ? buildVersionChangelogMarkdown(notes, versionSummary)
        : JSON.stringify({ summary: versionSummary, calibration, notes }, null, 2);
    const mime = format === 'md' ? 'text/markdown;charset=utf-8' : 'application/json;charset=utf-8';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qubrix-changelog-${versionSummary.currentVersion}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setFeedback({ type: 'ok', msg: `Exported release ledger (${versionSummary.currentVersion}.${format}).` });
  };

  const futurePlanItems = useMemo(
    () => notes.filter((n) => n.status !== 'shipped'),
    [notes]
  );

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((n) => {
      if (filterTab === 'shipped' && n.status !== 'shipped') return false;
      if (filterTab === 'roadmap' && n.status === 'shipped') return false;
      if (categoryFilter !== 'all' && n.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.versionTag.toLowerCase().includes(q) ||
        n.category.toLowerCase().includes(q) ||
        n.notes.toLowerCase().includes(q)
      );
    });
  }, [notes, filterTab, categoryFilter, searchQuery]);

  const counts = useMemo(() => {
    const shipped = versionSummary.shippedCount;
    const plannedActive = versionSummary.plannedCount + versionSummary.inProgressCount;
    const ideas = versionSummary.ideasCount;
    const roadmap = versionSummary.futureCount;
    return { all: notes.length, roadmap, shipped, plannedActive, ideas };
  }, [notes.length, versionSummary]);

  const categoriesList = useMemo(() => {
    const base = [
      'Platform & Admin',
      'UI & Reports',
      'BOS & HRM',
      'Documents & Security',
      'ML & Quant',
      'Trading Tools',
      'Data Feeds',
      'Launch Checklist',
      'User Idea',
    ];
    for (const n of notes) {
      if (n.category && !base.includes(n.category)) base.push(n.category);
    }
    return base;
  }, [notes]);

  const weightEntries = useMemo(() => {
    if (!calibration) return [];
    const w = calibration.adaptiveWeights;
    return [
      { key: 'Forecast ML', val: w.forecast, color: 'bg-sky-400' },
      { key: 'SMC Structure', val: w.structure, color: 'bg-indigo-400' },
      { key: 'Technical', val: w.technical, color: 'bg-emerald-400' },
      { key: 'Derivatives', val: w.derivatives, color: 'bg-cyan-400' },
      { key: 'Volume', val: w.volume, color: 'bg-amber-400' },
      { key: 'Sentiment', val: w.sentiment, color: 'bg-slate-400' },
    ];
  }, [calibration]);

  if (loading && !calibration) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-28 rounded-xl qb-panel" />
        <div className="h-64 rounded-xl qb-panel" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Dynamic Version Count Overview */}
      <div className="p-5 sm:p-6 rounded-xl qb-panel space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
              <GitBranch className="w-5 h-5 text-sky-500 dark:text-sky-400" />
              <h2 className="text-lg font-display font-bold text-slate-900 dark:text-slate-50">
                Version Count, Upgrade Ledger &amp; Future Launch Plans
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-600 dark:text-slate-300">
              <span className="font-semibold text-sky-600 dark:text-sky-300">
                Active Version {versionSummary.currentVersion}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                {versionSummary.shippedCount} Upgrades Shipped
              </span>
              <span aria-hidden="true">·</span>
              <span>Next Upgrade: {versionSummary.nextVersionTag}</span>
              <span aria-hidden="true">·</span>
              <span>Rolls .10 → next minor .01</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
              Every shipped feature increments the 2-digit version counter (.01 through .10 per
              minor series, rolling after .10 to the next minor .01 — e.g. v3.7.10 → v3.8.01).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleDownloadChangelog('md')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-white/[0.03] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-emerald-500" />
              <span>Export Changelog (.md)</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadChangelog('json')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-white/[0.03] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-sky-500" />
              <span>JSON</span>
            </button>
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={handleRetrainCalibration}
                  disabled={retraining}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-200 hover:bg-sky-500/20 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${retraining ? 'animate-spin' : ''}`} />
                  <span>{retraining ? 'Calibrating...' : 'Re-Train ML Calibration'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (composerOpen) {
                      setComposerOpen(false);
                    } else {
                      openComposerForStatus('shipped');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white hover:from-sky-400 hover:to-indigo-500 transition-all whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{composerOpen ? 'Close Upgrade Form' : 'Log Feature Upgrade / Plan'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Version Counter Strip (4-Column Clean KPI Grid) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08]">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Current Version Count
            </div>
            <div className="mt-1.5 text-2xl font-mono tabular-nums font-bold text-sky-600 dark:text-sky-300">
              {versionSummary.currentVersion}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Next: {versionSummary.nextVersionTag} (v3.7.10 → v3.8.01)
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08]">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Total Upgrades Shipped
            </div>
            <div className="mt-1.5 text-2xl font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
              {counts.shipped}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              10 upgrades per minor series
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08]">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Planned Launch Milestones
            </div>
            <div className="mt-1.5 text-2xl font-mono tabular-nums font-bold text-indigo-600 dark:text-indigo-300">
              {counts.plannedActive}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Ready for upcoming sprints
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08]">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Strategic Future Concepts
            </div>
            <div className="mt-1.5 text-2xl font-mono tabular-nums font-bold text-amber-600 dark:text-amber-300">
              {counts.ideas}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {counts.all} total tracked releases
            </div>
          </div>
        </div>

        {feedback && (
          <div
            className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center justify-between ${
              feedback.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
            }`}
          >
            <span>{feedback.msg}</span>
            <button onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Calibration KPI Grid */}
        {calibration && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-3 border-t border-slate-200 dark:border-white/[0.07]">
            <div className="lg:col-span-5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07]">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Graded Samples</div>
                <div className="mt-1 text-base font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {calibration.sampleCount}
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07]">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Platt Logistic Fit</div>
                <div className="mt-1 text-sm font-mono tabular-nums font-semibold text-sky-600 dark:text-sky-300">
                  a={calibration.plattSlope.toFixed(2)} · b={calibration.plattIntercept >= 0 ? '+' : ''}
                  {calibration.plattIntercept.toFixed(2)}
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07]">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Directional Accuracy</div>
                <div className="mt-1 text-base font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                  {calibration.directionalAccPct != null ? `${calibration.directionalAccPct}%` : '—'}
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07]">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">TP1 Goal Hit Rate</div>
                <div className="mt-1 text-base font-mono tabular-nums font-semibold text-cyan-600 dark:text-cyan-300">
                  {calibration.goalHitRatePct != null ? `${calibration.goalHitRatePct}%` : '—'}
                </div>
              </div>
            </div>

            {/* Learned Adaptive Pillar Weights */}
            <div className="lg:col-span-7 p-4 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <Cpu className="w-4 h-4 text-sky-500 dark:text-sky-400" />
                  <span>Active Adaptive Signal Weights (Closed-Loop Cloud SQL)</span>
                </div>
                <span className="text-[11px] font-mono text-slate-500">
                  Updated {new Date(calibration.updatedAt).toLocaleString()}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5">
                {weightEntries.map((item) => (
                  <div key={item.key} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-600 dark:text-slate-300">{item.key}</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-semibold">
                        {item.val}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/[0.06] overflow-hidden">
                      <div
                        className={`h-full ${item.color}`}
                        style={{ width: `${Math.min(100, item.val * 2.5)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono leading-relaxed">
                {calibration.calibrationNotes}
              </p>
            </div>
          </div>
        )}

        {/* Shipped Core Architecture Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 pt-1">
          {PIPELINE_CAPABILITIES.map((cap) => (
            <div
              key={cap.name}
              className="p-3 rounded-lg bg-slate-50/80 dark:bg-[#070B12]/80 border border-slate-200 dark:border-white/[0.06] flex items-start gap-2.5"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{cap.name}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {cap.detail}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* New Upgrade Note Composer */}
      {isAdmin && composerOpen && (
        <form
          onSubmit={handleCreateNote}
          className="p-5 rounded-xl qb-panel border border-sky-500/35 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Log New Feature Upgrade or Future Launch Plan
            </h3>
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                Version Tag (Auto: {suggestNextVersionTag(notes, newForm.status as 'shipped' | 'planned' | 'idea')})
              </label>
              <input
                type="text"
                value={newForm.versionTag}
                onChange={(e) => {
                  setTagManuallyEdited(true);
                  setNewForm((p) => ({ ...p, versionTag: e.target.value }));
                }}
                placeholder="v3.7.10"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400"
              />
            </div>
            <div className="lg:col-span-2">
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                Feature / Upgrade Title *
              </label>
              <input
                type="text"
                required
                value={newForm.title}
                onChange={(e) => setNewForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g. Public QR Document Verification Portal"
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                Category
              </label>
              <select
                value={newForm.category}
                onChange={(e) => setNewForm((p) => ({ ...p, category: e.target.value }))}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400"
              >
                {categoriesList.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Status
                </label>
                <select
                  value={newForm.status}
                  onChange={(e) => {
                    const nextStatus = e.target.value as 'idea' | 'planned' | 'in_progress' | 'shipped';
                    setNewForm((p) => ({
                      ...p,
                      status: nextStatus,
                      versionTag: tagManuallyEdited
                        ? p.versionTag
                        : suggestNextVersionTag(notes, nextStatus),
                    }));
                  }}
                  className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400"
                >
                  <option value="shipped">Shipped (+1 Count)</option>
                  <option value="planned">Planned Launch</option>
                  <option value="in_progress">In Progress</option>
                  <option value="idea">Future Concept</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Priority
                </label>
                <select
                  value={newForm.impactPriority}
                  onChange={(e) => setNewForm((p) => ({ ...p, impactPriority: e.target.value }))}
                  className="w-full px-2.5 py-2 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400"
                >
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
              Expected Impact / Summary (Optional)
            </label>
            <input
              type="text"
              value={newForm.accuracyImpact}
              onChange={(e) => setNewForm((p) => ({ ...p, accuracyImpact: e.target.value }))}
              placeholder="e.g. Adds 1-scan cryptographic authenticity verification on Invoices & Letters"
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
              Detailed Upgrade Specification *
            </label>
            <textarea
              required
              rows={3}
              value={newForm.notes}
              onChange={(e) => setNewForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Describe what was built or what should be launched next..."
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="px-3.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-white/[0.1] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingNew ? 'Saving...' : 'Save Version Record'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Interactive Pending Updates Checklist */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-5 border border-indigo-500/20">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <ListChecks className="w-5 h-5 text-indigo-500 dark:text-indigo-400" />
              Pending Updates &amp; Release Checklist ({pendingChecklist.pendingCount} Pending)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Live operational checklist tracking active sprint items, planned rollouts, and critical backlog deliverables before shipping to production.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums">
            {isAdmin && selectedPendingIds.length > 0 && (
              <button
                type="button"
                disabled={batchShipping}
                onClick={() => void handleBatchShipSelected()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs whitespace-nowrap"
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>
                  {batchShipping
                    ? 'Shipping Batch...'
                    : `Ship ${selectedPendingIds.length} Selected (+${selectedPendingIds.length} Ver)`}
                </span>
              </button>
            )}
            <div className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08]">
              <span className="text-slate-500">Completion: </span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                {pendingChecklist.overallCompletionPct}%
              </span>
            </div>
            {pendingChecklist.criticalPendingCount > 0 && (
              <div className="px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{pendingChecklist.criticalPendingCount} High / Critical</span>
              </div>
            )}
          </div>
        </div>

        {/* Completion Bar */}
        <div className="space-y-2">
          <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-white/[0.07] overflow-hidden flex">
            <div
              className="bg-gradient-to-r from-emerald-500 via-sky-500 to-indigo-500 transition-all duration-500"
              style={{ width: `${pendingChecklist.overallCompletionPct}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            <span>
              {pendingChecklist.shippedCount} Shipped · {pendingChecklist.inProgressCount} In Progress ·{' '}
              {pendingChecklist.plannedCount} Planned · {pendingChecklist.ideaCount} Concepts
            </span>
            <span>{pendingChecklist.totalItems} Total Tracked Items</span>
          </div>
        </div>

        {/* Checklist Filter Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all_pending', `All Pending (${pendingChecklist.pendingCount})`],
                ['in_progress', `In Progress (${pendingChecklist.inProgressCount})`],
                ['planned', `Planned (${pendingChecklist.plannedCount})`],
                ['idea', `Concepts (${pendingChecklist.ideaCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setChecklistStatus(key);
                  if (key !== 'all_pending') setChecklistIncludeDone(false);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  checklistStatus === key
                    ? 'border-indigo-500/45 bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 font-semibold'
                    : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#070B12] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter pending checklist priority"
              value={checklistPriority}
              onChange={(e) => setChecklistPriority(e.target.value as typeof checklistPriority)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-800 dark:text-slate-200"
            >
              <option value="all">All Priorities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>

            <select
              aria-label="Filter pending checklist category"
              value={checklistCategory}
              onChange={(e) => setChecklistCategory(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-800 dark:text-slate-200"
            >
              <option value="all">All Categories</option>
              {categoriesList.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none px-2">
              <input
                type="checkbox"
                checked={checklistIncludeDone}
                onChange={(e) => setChecklistIncludeDone(e.target.checked)}
                className="rounded border-slate-300 dark:border-white/20 text-sky-500 focus:ring-sky-500"
              />
              <span>Show Completed</span>
            </label>
          </div>
        </div>

        {/* Admin Quick-Add Pending Task Bar */}
        {isAdmin && (
          <form
            onSubmit={handleQuickAddPending}
            className="p-3 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
          >
            <input
              type="text"
              value={quickTaskTitle}
              onChange={(e) => setQuickTaskTitle(e.target.value)}
              placeholder="+ Quick add pending update or milestone..."
              aria-label="Quick add pending update"
              className="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400"
            />
            <select
              value={quickTaskCategory}
              onChange={(e) => setQuickTaskCategory(e.target.value)}
              aria-label="Quick add category"
              className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-800 dark:text-slate-200"
            >
              {categoriesList.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <select
              value={quickTaskStatus}
              onChange={(e) => setQuickTaskStatus(e.target.value as 'planned' | 'in_progress')}
              aria-label="Quick add status"
              className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-800 dark:text-slate-200"
            >
              <option value="planned">Planned</option>
              <option value="in_progress">In Progress</option>
            </select>
            <select
              value={quickTaskPriority}
              onChange={(e) => setQuickTaskPriority(e.target.value as 'critical' | 'high' | 'medium' | 'low')}
              aria-label="Quick add priority"
              className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-800 dark:text-slate-200"
            >
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
            <button
              type="submit"
              disabled={quickAdding || !quickTaskTitle.trim()}
              className="inline-flex items-center justify-center gap-1 px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-500 disabled:opacity-45 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {quickAdding ? 'Adding...' : 'Add Pending'}
            </button>
          </form>
        )}

        {/* Checklist Items */}
        <div className="divide-y divide-slate-200 dark:divide-white/[0.06] rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#070B12] overflow-hidden">
          {pendingChecklist.items.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              All items in this checklist view are completed! Toggle &ldquo;Show Completed&rdquo; or add a new pending milestone above.
            </div>
          ) : (
            pendingChecklist.items.map((item) => {
              const isDone = item.status === 'shipped';
              const meta = STATUS_META[item.status] ?? STATUS_META.planned;
              const isSelected = selectedPendingIds.includes(item.id);
              return (
                <div
                  key={item.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    {isAdmin && !isDone && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleSelectPending(item.id)}
                        aria-label={`Select ${item.title} for batch ship`}
                        className="mt-1 rounded border-slate-300 dark:border-white/20 text-emerald-500 shrink-0"
                      />
                    )}
                    {isAdmin ? (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(item.id, isDone ? 'planned' : 'shipped')}
                        aria-label={isDone ? `Reopen ${item.title}` : `Mark ${item.title} shipped`}
                        className="mt-0.5 text-slate-500 dark:text-slate-400 hover:text-emerald-500 shrink-0"
                        title={isDone ? 'Reopen as Planned' : 'Mark Complete (Ship +1 Version)'}
                      >
                        {isDone ? (
                          <CheckSquare className="w-4 h-4 text-emerald-500" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    ) : (
                      <span className="mt-0.5 shrink-0">
                        {isDone ? (
                          <CheckSquare className="w-4 h-4 text-emerald-500" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400" />
                        )}
                      </span>
                    )}

                    <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            isDone
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {item.title.replace(/^Future Plan:\s*/i, '')}
                        </span>
                        <span className="font-mono text-[11px] text-sky-600 dark:text-sky-300">
                          {item.rolledTag}
                        </span>
                        <span className={`text-[11px] font-medium ${meta.textClass}`}>
                          {meta.label}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{item.category}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-mono uppercase font-semibold ${
                            PRIORITY_COLORS[item.impactPriority] ?? 'text-slate-400'
                          }`}
                        >
                          {item.impactPriority}
                        </span>
                        {item.accuracyImpact && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-md">{item.accuracyImpact}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 sm:pl-4">
                    <div className="w-24 space-y-1">
                      <div className="flex justify-between text-[10px] font-mono tabular-nums text-slate-500">
                        <span>Progress</span>
                        <span>{item.progressPct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            isDone
                              ? 'bg-emerald-500'
                              : item.status === 'in_progress'
                              ? 'bg-indigo-500'
                              : 'bg-sky-500'
                          }`}
                          style={{ width: `${item.progressPct}%` }}
                        />
                      </div>
                    </div>

                    {isAdmin && !isDone && item.status !== 'in_progress' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(item.id, 'in_progress')}
                        className="px-2.5 py-1 rounded-md border border-indigo-500/35 bg-indigo-500/10 text-[11px] font-medium text-indigo-700 dark:text-indigo-200 hover:bg-indigo-500/20 whitespace-nowrap"
                      >
                        Start Work
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Strategic Future Plans Blueprint Section */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Compass className="w-4 h-4 text-sky-500 dark:text-sky-400" />
              Future Plans — What We Should Launch Next ({futurePlanItems.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              High-impact next releases across Trading Automation, Cryptographic Verification,
              Passkey Security, BOS Payroll, and Partner Scale.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFilterTab('roadmap')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              <Rocket className="w-3.5 h-3.5 text-sky-500" />
              Filter Roadmap ({counts.roadmap})
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => openComposerForStatus('planned')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 text-xs font-semibold text-sky-700 dark:text-sky-200 hover:bg-sky-500/20"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Future Plan
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {futurePlanItems.slice(0, 9).map((plan, idx) => {
            const meta = STATUS_META[plan.status] ?? STATUS_META.planned;
            return (
              <article
                key={plan.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.08] flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-sky-600 dark:text-sky-300">
                      Plan #{idx + 1}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{plan.versionTag}</span>
                    <span aria-hidden="true">·</span>
                    <span className={meta.textClass}>{meta.label}</span>
                  </div>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                    {plan.title.replace(/^Future Plan:\s*/i, '')}
                  </h4>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {plan.category} ·{' '}
                    <span className={PRIORITY_COLORS[plan.impactPriority] ?? 'text-slate-400'}>
                      {plan.impactPriority.toUpperCase()} PRIORITY
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
                    {plan.notes}
                  </p>
                </div>

                {isAdmin && (
                  <div className="pt-2 border-t border-slate-200 dark:border-white/[0.06] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleStatusChange(plan.id, 'shipped')}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      Mark Shipped (+1 Version Count)
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditing(plan)}
                      className="text-[11px] text-slate-500 hover:text-sky-500"
                    >
                      Edit
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/* Filter Toolbar & Persistent Version / Upgrade Notes Ledger */}
      <div className="p-5 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-[#06090F] border border-slate-200 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => setFilterTab('all')}
              className={`px-3 py-1.5 text-xs rounded-md font-medium transition-colors ${
                filterTab === 'all'
                  ? 'bg-sky-500 text-white dark:text-slate-950 font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              All ({counts.all})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('shipped')}
              className={`px-3 py-1.5 text-xs rounded-md font-medium transition-colors ${
                filterTab === 'shipped'
                  ? 'bg-sky-500 text-white dark:text-slate-950 font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Shipped Upgrades ({counts.shipped})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('roadmap')}
              className={`px-3 py-1.5 text-xs rounded-md font-medium transition-colors ${
                filterTab === 'roadmap'
                  ? 'bg-sky-500 text-white dark:text-slate-950 font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Future Plans ({counts.roadmap})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-400"
            >
              <option value="all">All Categories</option>
              {categoriesList.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search version tag, title, or notes..."
              className="w-full sm:w-64 px-3 py-1.5 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400"
            />
          </div>
        </div>

        <div className="space-y-3">
          {filteredNotes.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No version notes match this filter yet.
            </div>
          ) : (
            filteredNotes.map((note) => {
              const meta = STATUS_META[note.status] ?? STATUS_META.idea;
              const isEditing = editingId === note.id;
              const upgradeSeq = versionSummary.upgradeNumbersById[note.id];
              const rolledTag = versionSummary.rolledTagsById[note.id];

              if (isEditing) {
                return (
                  <div
                    key={note.id}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-sky-500/40 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                      <input
                        type="text"
                        value={editForm.versionTag}
                        onChange={(e) => setEditForm((p) => ({ ...p, versionTag: e.target.value }))}
                        className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={editForm.title}
                        onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}
                        className="lg:col-span-2 px-2.5 py-1.5 text-xs bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                      />
                      <select
                        value={editForm.category}
                        onChange={(e) => setEditForm((p) => ({ ...p, category: e.target.value }))}
                        className="px-2 py-1.5 text-xs bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                      >
                        {categoriesList.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={editForm.status}
                          onChange={(e) => setEditForm((p) => ({ ...p, status: e.target.value }))}
                          className="px-2 py-1.5 text-xs bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                        >
                          <option value="shipped">Shipped</option>
                          <option value="planned">Planned Launch</option>
                          <option value="in_progress">In Progress</option>
                          <option value="idea">Future Concept</option>
                        </select>
                        <select
                          value={editForm.impactPriority}
                          onChange={(e) =>
                            setEditForm((p) => ({ ...p, impactPriority: e.target.value }))
                          }
                          className="px-2 py-1.5 text-xs bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                        >
                          <option value="critical">Critical</option>
                          <option value="high">High</option>
                          <option value="medium">Medium</option>
                          <option value="low">Low</option>
                        </select>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={editForm.accuracyImpact}
                      onChange={(e) =>
                        setEditForm((p) => ({ ...p, accuracyImpact: e.target.value }))
                      }
                      placeholder="Expected impact..."
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                    />
                    <textarea
                      rows={3}
                      value={editForm.notes}
                      onChange={(e) => setEditForm((p) => ({ ...p, notes: e.target.value }))}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-white/[0.1] text-slate-600 dark:text-slate-300"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(note.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-500 text-white dark:text-slate-950"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Save
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={note.id}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-[#070B12] border border-slate-200 dark:border-white/[0.07] hover:border-slate-300 dark:hover:border-white/[0.14] transition-colors space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        {rolledTag ? (
                          <>
                            <span className="font-mono font-bold text-sky-600 dark:text-sky-300">
                              {rolledTag}
                            </span>
                            {note.versionTag !== rolledTag && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-slate-400">({note.versionTag})</span>
                              </>
                            )}
                          </>
                        ) : (
                          <span className="font-mono font-semibold text-sky-600 dark:text-sky-300">
                            {note.versionTag}
                          </span>
                        )}
                        {upgradeSeq !== undefined && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                              Upgrade #{upgradeSeq}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className={`font-medium ${meta.textClass}`}>{meta.label}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Layers className="w-3 h-3 text-slate-400" />
                          {note.category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-mono uppercase ${
                            PRIORITY_COLORS[note.impactPriority] ?? 'text-slate-400'
                          }`}
                        >
                          {note.impactPriority}
                        </span>
                        {note.isSystemRelease && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-slate-400">Core Release</span>
                          </>
                        )}
                      </div>
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {note.title}
                      </h4>
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <select
                          aria-label={`Change status for ${note.title}`}
                          value={note.status}
                          onChange={(e) => handleStatusChange(note.id, e.target.value)}
                          className="px-2 py-1 text-[11px] font-mono bg-white dark:bg-[#0B1019] border border-slate-300 dark:border-white/[0.1] rounded-md text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-400"
                        >
                          <option value="shipped">Shipped</option>
                          <option value="planned">Planned Launch</option>
                          <option value="in_progress">In Progress</option>
                          <option value="idea">Future Concept</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => startEditing(note)}
                          aria-label={`Edit ${note.title}`}
                          className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-sky-500 dark:hover:text-sky-300 hover:bg-slate-200/60 dark:hover:bg-white/[0.05] transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {!note.isSystemRelease && (
                          <button
                            type="button"
                            onClick={() => handleDeleteNote(note.id)}
                            aria-label={`Delete ${note.title}`}
                            className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 hover:bg-slate-200/60 dark:hover:bg-white/[0.05] transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {note.accuracyImpact && (
                    <div className="text-xs font-mono text-emerald-700 dark:text-emerald-300/90 bg-emerald-500/[0.08] border border-emerald-500/20 rounded-md px-2.5 py-1.5">
                      Impact: {note.accuracyImpact}
                    </div>
                  )}

                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                    {note.notes}
                  </p>

                  <div className="text-[10px] font-mono text-slate-400 dark:text-slate-500 pt-1">
                    Updated {new Date(note.updatedAt).toLocaleString()}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
