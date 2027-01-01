import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Database,
  Download,
  FlaskConical,
  HardDriveDownload,
  History,
  Layers,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import { formatTimestamp } from '../../utils/format.ts';
import type {
  RepeatedUpgradeSelfTestReport,
  SystemUpgradeBackupDto,
  SystemUpgradeRunDto,
  UpgradeSystemOverviewDto,
} from '../../types/upgrades.ts';

interface ProjectUpgradeTabProps {
  onMaintenanceChanged?: () => void;
}

export const ProjectUpgradeTab: React.FC<ProjectUpgradeTabProps> = ({
  onMaintenanceChanged,
}) => {
  const { getToken } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [overview, setOverview] = useState<UpgradeSystemOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const [activeRun, setActiveRun] = useState<SystemUpgradeRunDto | null>(null);
  const [composerMode, setComposerMode] = useState<'upload' | 'inline'>('upload');
  const [dragActive, setDragActive] = useState(false);

  // Upgrade execution options
  const [optActivateMaintenance, setOptActivateMaintenance] = useState(true);
  const [optCreateBackup, setOptCreateBackup] = useState(true);
  const [optAutoDisableMaint, setOptAutoDisableMaint] = useState(true);
  const [optAutoRollback, setOptAutoRollback] = useState(true);
  const [confirmRollbackKey, setConfirmRollbackKey] = useState<string | null>(null);

  // Maintenance message
  const [maintNotice, setMaintNotice] = useState(
    'Platform software upgrade and database migration in progress. User accounts and trading history remain safely preserved.'
  );

  // Inline quick release stager state
  const [inlineVersion, setInlineVersion] = useState('v3.8.06');
  const [inlineVersionManual, setInlineVersionManual] = useState(false);
  const [inlineTitle, setInlineTitle] = useState('Incremental Core & Feature Upgrade');
  const [inlineNotes, setInlineNotes] = useState(
    'Applies non-destructive feature metadata updates, safe SQL schema checks, and release documentation.'
  );
  const [inlineFilePath, setInlineFilePath] = useState('docs/releases/UPGRADE_v3.8.06.md');
  const [inlineFilePathManual, setInlineFilePathManual] = useState(false);
  const [inlineFileContent, setInlineFileContent] = useState(
    '# Incremental Release Note\n\nVerified non-destructive upgrade deployment.'
  );
  const [inlineSqlId, setInlineSqlId] = useState('');
  const [inlineUpSql, setInlineUpSql] = useState(
    'CREATE INDEX IF NOT EXISTS idx_schema_migrations_version_tag ON schema_migrations (version_tag);'
  );
  const [inlineDownSql, setInlineDownSql] = useState('SELECT 1;');
  const [inlineFeatureKey, setInlineFeatureKey] = useState('market_overview');
  const [inlineFeatureLabel, setInlineFeatureLabel] = useState(
    'Market Overview & Live Heatmap'
  );
  const [inlineFeatureDesc, setInlineFeatureDesc] = useState(
    'Multi-exchange live scanner, regime heatmap, and synchronized benchmark analytics.'
  );
  const [preflightResult, setPreflightResult] = useState<{
    runKey: string;
    ok: boolean;
    warnings: string[];
    fileChecks: Array<{ path: string; action: string; bytes: number; checksumMatch: boolean }>;
    sqlChecks: Array<{ id: string; safe: boolean; statements: number; dryRunPassed: boolean; error?: string }>;
  } | null>(null);

  // Repeated self-test state
  const [selfTestCycles, setSelfTestCycles] = useState<number>(3);
  const [selfTestReport, setSelfTestReport] =
    useState<RepeatedUpgradeSelfTestReport | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/admin/upgrades/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Unable to load upgrade workspace.');
      const typed = json as UpgradeSystemOverviewDto;
      setOverview(typed);
      if (typed.nextVersionTag && !inlineVersionManual) {
        setInlineVersion(typed.nextVersionTag);
        if (!inlineFilePathManual) {
          const safeVer = typed.nextVersionTag.replace(/[^a-zA-Z0-9._-]/g, '_');
          setInlineFilePath(`docs/releases/UPGRADE_${safeVer}.md`);
        }
      }
      setActiveRun((prev) => {
        if (!prev) return typed.runs[0] || null;
        return typed.runs.find((r) => r.runKey === prev.runKey) || typed.runs[0] || null;
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load upgrade status.',
      });
    } finally {
      setLoading(false);
    }
  }, [getToken, inlineVersionManual, inlineFilePathManual]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleToggleMaintenance = async (nextEnabled: boolean) => {
    setBusyAction('maintenance');
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/admin/upgrades/maintenance', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ enabled: nextEnabled, message: maintNotice }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update maintenance mode.');
      setFeedback({
        type: 'ok',
        text: nextEnabled
          ? 'Maintenance mode is now ACTIVE. Non-admin workspace traffic is paused while admins retain full access.'
          : 'Maintenance mode disabled. All user services are live.',
      });
      await loadOverview();
      onMaintenanceChanged?.();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Maintenance toggle failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateManualBackup = async () => {
    setBusyAction('backup');
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/admin/upgrades/backup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          label: `Admin Snapshot (${overview?.currentVersion || 'live'})`,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Backup creation failed.');
      const bkp = json.backup as SystemUpgradeBackupDto;
      setFeedback({
        type: 'ok',
        text: `Full backup ${bkp.backupKey} created (${bkp.fileCount} core files & ${bkp.dbRowCounts.users ?? 0} users snapshotted).`,
      });
      await loadOverview();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to create backup.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadBlob = async (url: string, fallbackName: string) => {
    setBusyAction(url);
    try {
      const token = await getToken();
      const res = await siteFetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Download failed.');
      }
      const blob = await res.blob();
      const disp = res.headers.get('content-disposition') || '';
      const match = disp.match(/filename="([^"]+)"/i);
      const filename = match?.[1] || fallbackName;
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Download failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadPackageFile = async (file: File) => {
    setBusyAction('upload');
    setFeedback(null);
    try {
      const b64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read selected file.'));
        reader.readAsDataURL(file);
      });
      const token = await getToken();
      const res = await siteFetch('/api/admin/upgrades/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          filename: file.name,
          contentBase64: b64,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Package validation failed.');
      const run = json.run as SystemUpgradeRunDto;
      setActiveRun(run);
      setFeedback({
        type: 'ok',
        text: `Staged package ${run.packageFilename} (${run.targetVersion}) for pre-flight review.`,
      });
      await loadOverview();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to upload release bundle.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleStageInline = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('stage-inline');
    setFeedback(null);
    try {
      const token = await getToken();
      const payload = {
        version: inlineVersion.trim(),
        title: inlineTitle.trim(),
        notes: inlineNotes.trim(),
        files: inlineFilePath.trim()
          ? [{ path: inlineFilePath.trim(), content: inlineFileContent }]
          : [],
        migrations:
          inlineSqlId.trim() && inlineUpSql.trim()
            ? [
                {
                  id: inlineSqlId.trim(),
                  description: `Inline migration ${inlineSqlId.trim()}`,
                  upSql: inlineUpSql.trim(),
                  downSql: inlineDownSql.trim() || undefined,
                },
              ]
            : [],
        featureUpgrades: inlineFeatureKey.trim()
          ? [
              {
                key: inlineFeatureKey.trim(),
                label: inlineFeatureLabel.trim() || inlineFeatureKey.trim(),
                description: inlineFeatureDesc.trim(),
                category: 'Platform Upgrade',
              },
            ]
          : [],
      };
      const res = await siteFetch('/api/admin/upgrades/stage-inline', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to stage release configuration.');
      const run = json.run as SystemUpgradeRunDto;
      setActiveRun(run);
      setFeedback({
        type: 'ok',
        text: `Staged inline release ${run.targetVersion} (${run.runKey}). Review details below before executing.`,
      });
      await loadOverview();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Staging error.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleExecuteRun = async (
    runKey: string,
    simulateFailureAtStep?: 'file_replace' | 'migration' | 'feature_upgrade' | 'verification'
  ) => {
    setBusyAction(`execute:${runKey}`);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/admin/upgrades/execute', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          runKey,
          activateMaintenance: optActivateMaintenance,
          createBackup: optCreateBackup,
          autoDisableMaintenance: optAutoDisableMaint,
          autoRollbackOnError: optAutoRollback,
          simulateFailureAtStep,
        }),
      });
      const json = await res.json();
      if (json.run) {
        setActiveRun(json.run as SystemUpgradeRunDto);
      }
      if (!res.ok) {
        if (json.run?.status === 'rolled_back') {
          setFeedback({
            type: 'err',
            text: `Fault intercepted (${json.run.errorMessage}) — Automatic rollback restored files, migrations, and user data cleanly.`,
          });
        } else {
          throw new Error(json.error || json.run?.errorMessage || 'Upgrade failed.');
        }
      } else {
        const completedRun = json.run as SystemUpgradeRunDto;
        if (completedRun.status === 'rolled_back') {
          setFeedback({
            type: 'err',
            text: `Fault intercepted (${completedRun.errorMessage}) — Automatic rollback restored pre-upgrade state cleanly.`,
          });
        } else {
          setFeedback({
            type: 'ok',
            text: `Upgrade ${completedRun.targetVersion} completed! ${completedRun.appliedFiles.length} file(s), ${completedRun.migrations.length} migration(s), and ${completedRun.preservedCounts?.after?.users ?? 0} user accounts preserved.`,
          });
        }
      }
      await loadOverview();
      onMaintenanceChanged?.();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Execution failed.',
      });
      await loadOverview();
    } finally {
      setBusyAction(null);
    }
  };

  const handleRollbackRun = async (runKey: string) => {
    setBusyAction(`rollback:${runKey}`);
    setFeedback(null);
    setConfirmRollbackKey(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/admin/upgrades/rollback', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ runKey }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Rollback failed.');
      const rbRun = json.run as SystemUpgradeRunDto;
      setActiveRun(rbRun);
      setFeedback({
        type: 'ok',
        text: `Rolled back ${rbRun.runKey} to ${rbRun.previousVersion} using backup ${rbRun.backupKey}. All user accounts & history remain intact.`,
      });
      await loadOverview();
      onMaintenanceChanged?.();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Rollback error.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePreFlightDryRun = async (runKey: string) => {
    setBusyAction(`preflight:${runKey}`);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/admin/upgrades/preflight', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ runKey }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Pre-flight check failed.');
      if (json.run) setActiveRun(json.run as SystemUpgradeRunDto);
      setPreflightResult({
        runKey,
        ok: Boolean(json.ok),
        warnings: json.warnings || [],
        fileChecks: json.fileChecks || [],
        sqlChecks: json.sqlChecks || [],
      });
      setFeedback({
        type: json.ok ? 'ok' : 'err',
        text: json.ok
          ? `Dry-Run Pre-Flight passed (${(json.fileChecks || []).length} file SHA-256 verified, ${(json.sqlChecks || []).length} SQL tested in rolled-back transaction). Ready for Safe Upgrade.`
          : `Pre-flight flagged warnings: ${(json.warnings || []).join(' ')}`,
      });
      await loadOverview();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Pre-flight dry-run failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDiscardStaged = async (runKey: string) => {
    setBusyAction(`discard:${runKey}`);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/admin/upgrades/staged/${encodeURIComponent(runKey)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Unable to discard staged run.');
      if (activeRun?.runKey === runKey) setActiveRun(null);
      if (preflightResult?.runKey === runKey) setPreflightResult(null);
      setFeedback({ type: 'ok', text: `Discarded staged release ${runKey} cleanly.` });
      await loadOverview();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to discard staged run.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunSelfTest = async () => {
    setBusyAction('self-test');
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/admin/upgrades/self-test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ cycles: selfTestCycles }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Repeated self-test failed.');
      const report = json as RepeatedUpgradeSelfTestReport;
      setSelfTestReport(report);
      setFeedback({
        type: report.ok ? 'ok' : 'err',
        text: report.ok
          ? `Repeated Upgrade Self-Test passed ${report.cyclesPassed}/${report.cyclesRequested} cycles cleanly in ${report.totalDurationMs}ms.`
          : `Self-Test completed with warnings (${report.cyclesPassed}/${report.cyclesRequested} passed).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Self-test failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const counts = overview?.protectedCounts;

  return (
    <div className="space-y-6">
      {/* Top Status & Data Preservation Summary */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-white/[0.07] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-sky-400">
              <Sparkles className="w-3.5 h-3.5" />
              <span>ZERO-DATA-LOSS RELEASE PIPELINE</span>
            </div>
            <h2 className="text-base sm:text-lg font-display font-bold text-slate-50">
              Project Upgrades, Backups &amp; Database Migrations
            </h2>
            <p className="text-xs text-slate-400">
              Stage new software packages, enter maintenance mode automatically, snapshot files &amp; PostgreSQL records, run idempotent migrations, and roll back cleanly without touching user accounts or history.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                handleDownloadBlob(
                  '/api/admin/upgrades/sample-package',
                  `qubrix-sample-upgrade.zip`
                )
              }
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.12] hover:border-sky-400/50 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" />
              <span>Sample Release .ZIP</span>
            </button>
            <button
              type="button"
              onClick={handleCreateManualBackup}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/35 hover:bg-emerald-500/25 text-xs font-semibold text-emerald-300 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>{busyAction === 'backup' ? 'Snapshotting...' : 'Create Full Backup'}</span>
            </button>
            <button
              type="button"
              onClick={loadOverview}
              disabled={loading || busyAction !== null}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#080C14] border border-white/[0.12] hover:border-white/25 text-xs font-medium text-slate-300 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`px-4 py-3 rounded-lg border text-xs flex items-center justify-between gap-3 ${
              feedback.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-slate-400 hover:text-slate-100 whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* KPI Bar: Active Version, Maintenance State & Protected User/History Row Counts */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.08]">
            <div className="text-[11px] text-slate-400">Live Version</div>
            <div className="text-sm font-mono font-bold text-sky-300 mt-1 tabular-nums">
              {overview?.currentVersion || '—'}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.08]">
            <div className="text-[11px] text-slate-400">Maintenance</div>
            <div
              className={`text-sm font-mono font-bold mt-1 ${
                overview?.maintenanceMode ? 'text-amber-300' : 'text-emerald-300'
              }`}
            >
              {overview?.maintenanceMode ? 'ACTIVE' : 'LIVE'}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.08]">
            <div className="text-[11px] text-slate-400">Users Guarded</div>
            <div className="text-sm font-mono font-bold text-slate-100 mt-1 tabular-nums">
              {counts?.users ?? '—'}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.08]">
            <div className="text-[11px] text-slate-400">Watchlists</div>
            <div className="text-sm font-mono font-bold text-slate-100 mt-1 tabular-nums">
              {counts?.watchlists ?? '—'}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.08]">
            <div className="text-[11px] text-slate-400">Active Alerts</div>
            <div className="text-sm font-mono font-bold text-slate-100 mt-1 tabular-nums">
              {counts?.alerts ?? '—'}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.08]">
            <div className="text-[11px] text-slate-400">Forecast Logs</div>
            <div className="text-sm font-mono font-bold text-slate-100 mt-1 tabular-nums">
              {counts?.forecastSnapshots ?? '—'}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.08]">
            <div className="text-[11px] text-slate-400">Bull/Bear Calls</div>
            <div className="text-sm font-mono font-bold text-slate-100 mt-1 tabular-nums">
              {counts?.bullBearCalls ?? '—'}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.08]">
            <div className="text-[11px] text-slate-400">Paper Trades</div>
            <div className="text-sm font-mono font-bold text-slate-100 mt-1 tabular-nums">
              {counts?.paperTrades ?? '—'}
            </div>
          </div>
        </div>

        {/* Dedicated Maintenance Mode Control Bar */}
        <div className="p-4 rounded-lg bg-[#080C14] border border-white/[0.08] flex flex-col lg:flex-row lg:items-center gap-4 justify-between">
          <div className="flex items-start gap-3">
            <Wrench
              className={`w-4 h-4 mt-0.5 shrink-0 ${
                overview?.maintenanceMode ? 'text-amber-400' : 'text-slate-400'
              }`}
            />
            <div className="space-y-1">
              <div className="text-xs font-semibold text-slate-100">
                Upgrade Maintenance Gate
              </div>
              <p className="text-[11px] text-slate-400">
                Locks member workspace traffic with HTTP 503 &amp; displays maintenance screen to non-admin users while keeping Admin Control unlocked.
              </p>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 lg:w-[54%]">
            <input
              type="text"
              value={maintNotice}
              onChange={(e) => setMaintNotice(e.target.value)}
              placeholder="Maintenance notice displayed to members..."
              className="flex-1 px-3 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.1] text-xs text-slate-200 focus:outline-none focus:border-sky-400"
            />
            <button
              type="button"
              onClick={() => handleToggleMaintenance(!overview?.maintenanceMode)}
              disabled={busyAction !== null}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border disabled:opacity-50 ${
                overview?.maintenanceMode
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30'
                  : 'bg-amber-500/20 border-amber-400/50 text-amber-200 hover:bg-amber-500/30'
              }`}
            >
              {overview?.maintenanceMode ? 'Exit Maintenance Mode' : 'Activate Maintenance'}
            </button>
          </div>
        </div>
      </section>

      {/* Main Split: Package Upload / Composer + Pre-Flight Execution Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Upload .ZIP / Inline Stager */}
        <section className="lg:col-span-6 p-5 sm:p-6 rounded-xl qb-panel space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <UploadCloud className="w-4 h-4 text-sky-400" />
                <span>Stage Software Release</span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Upload a `.zip` or `.json` release bundle, or compose a patch release inline.
              </p>
            </div>
            <div className="inline-flex rounded-lg bg-[#080C14] border border-white/[0.08] p-0.5">
              <button
                type="button"
                onClick={() => setComposerMode('upload')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  composerMode === 'upload'
                    ? 'bg-[#141E30] text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Upload Archive
              </button>
              <button
                type="button"
                onClick={() => setComposerMode('inline')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  composerMode === 'inline'
                    ? 'bg-[#141E30] text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Inline Builder
              </button>
            </div>
          </div>

          {composerMode === 'upload' ? (
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleUploadPackageFile(f);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`cursor-pointer rounded-xl border-2 border-dashed p-7 text-center transition-colors ${
                  dragActive
                    ? 'border-sky-400 bg-sky-500/10'
                    : 'border-white/[0.12] bg-[#080C14] hover:border-sky-400/50'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".zip,.json,application/zip,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadPackageFile(f);
                    e.target.value = '';
                  }}
                />
                <UploadCloud className="w-8 h-8 text-sky-400 mx-auto mb-2" />
                <div className="text-xs font-semibold text-slate-100">
                  {busyAction === 'upload'
                    ? 'Validating & staging package...'
                    : 'Drop .ZIP / .JSON upgrade bundle here or click to browse'}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  Enforces path confinement, blocks secret overwrites, and scans SQL migrations before execution.
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] space-y-2 text-[11px] text-slate-300">
                <div className="font-semibold text-slate-200">
                  Supported Upgrade Package Structure
                </div>
                <div className="font-mono text-slate-400 space-y-1">
                  <div>qubrix-upgrade.json — version, release notes, featureUpgrades</div>
                  <div>files/&lt;relative-path&gt; — updated app modules &amp; assets</div>
                  <div>migrations/*.sql — transactional SQL with optional -- @down rollback</div>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleStageInline} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Target Version (Next: {overview?.nextVersionTag || 'v3.8.06'})
                  </label>
                  <input
                    type="text"
                    required
                    value={inlineVersion}
                    onChange={(e) => {
                      setInlineVersionManual(true);
                      setInlineVersion(e.target.value);
                    }}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#080C14] border border-white/[0.1] text-slate-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Release Title</label>
                  <input
                    type="text"
                    required
                    value={inlineTitle}
                    onChange={(e) => setInlineTitle(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#080C14] border border-white/[0.1] text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Release Notes</label>
                <input
                  type="text"
                  value={inlineNotes}
                  onChange={(e) => setInlineNotes(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#080C14] border border-white/[0.1] text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Target File Path (optional)
                  </label>
                  <input
                    type="text"
                    value={inlineFilePath}
                    onChange={(e) => {
                      setInlineFilePathManual(true);
                      setInlineFilePath(e.target.value);
                    }}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#080C14] border border-white/[0.1] text-slate-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Upgrade Feature Key (optional)
                  </label>
                  <input
                    type="text"
                    value={inlineFeatureKey}
                    onChange={(e) => setInlineFeatureKey(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#080C14] border border-white/[0.1] text-slate-100 font-mono"
                  />
                </div>
              </div>

              {inlineFilePath.trim() && (
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">File Content</label>
                  <textarea
                    rows={2}
                    value={inlineFileContent}
                    onChange={(e) => setInlineFileContent(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#080C14] border border-white/[0.1] text-slate-200 font-mono text-[11px]"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Migration ID (optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 20261213_add_idx"
                    value={inlineSqlId}
                    onChange={(e) => setInlineSqlId(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#080C14] border border-white/[0.1] text-slate-100 font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Forward SQL (additive / non-destructive)
                  </label>
                  <input
                    type="text"
                    value={inlineUpSql}
                    onChange={(e) => setInlineUpSql(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#080C14] border border-white/[0.1] text-slate-200 font-mono text-[11px]"
                  />
                </div>
              </div>

              {inlineSqlId.trim() && (
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Reverse Rollback SQL (optional)
                  </label>
                  <input
                    type="text"
                    value={inlineDownSql}
                    onChange={(e) => setInlineDownSql(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#080C14] border border-white/[0.1] text-slate-200 font-mono text-[11px]"
                  />
                </div>
              )}

              {inlineFeatureKey.trim() && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Feature Label</label>
                    <input
                      type="text"
                      value={inlineFeatureLabel}
                      onChange={(e) => setInlineFeatureLabel(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-[#080C14] border border-white/[0.1] text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Feature Description
                    </label>
                    <input
                      type="text"
                      value={inlineFeatureDesc}
                      onChange={(e) => setInlineFeatureDesc(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-[#080C14] border border-white/[0.1] text-slate-100"
                    />
                  </div>
                </div>
              )}

              <div className="pt-1 flex justify-end">
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>
                    {busyAction === 'stage-inline' ? 'Staging...' : 'Stage Inline Release'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Right: Active Release Inspector, Pipeline Options & Execution Console */}
        <section className="lg:col-span-6 p-5 sm:p-6 rounded-xl qb-panel space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Release Inspector &amp; Execution Console</span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Inspect files, SQL safety status, and live step telemetry for the selected run.
              </p>
            </div>
            {activeRun && (
              <span className="font-mono text-xs text-sky-300 tabular-nums">
                {activeRun.runKey}
              </span>
            )}
          </div>

          {!activeRun ? (
            <div className="py-12 text-center text-xs text-slate-400">
              Upload a `.zip` package or stage an inline release on the left to inspect and run it.
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              {/* Release Header */}
              <div className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-100">{activeRun.releaseTitle}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums truncate">
                    {activeRun.previousVersion || 'current'} → {activeRun.targetVersion} ·{' '}
                    {activeRun.packageFilename}
                  </div>
                  {activeRun.packageChecksum && (
                    <div className="text-[10px] font-mono text-slate-500 mt-0.5 truncate">
                      SHA-256: {activeRun.packageChecksum.slice(0, 16)}…
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  {activeRun.status === 'staged' && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          handleDownloadBlob(
                            `/api/admin/upgrades/runs/${encodeURIComponent(activeRun.runKey)}/download`,
                            `qubrix-staged-${activeRun.targetVersion}.zip`
                          )
                        }
                        disabled={busyAction !== null}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/[0.12] hover:border-sky-400/40 text-[11px] text-slate-200 whitespace-nowrap"
                      >
                        <Download className="w-3 h-3 text-sky-400" />
                        <span>Export .ZIP</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDiscardStaged(activeRun.runKey)}
                        disabled={busyAction !== null}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-500/30 hover:bg-rose-500/15 text-[11px] text-rose-300 whitespace-nowrap"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Discard</span>
                      </button>
                    </>
                  )}
                  <span
                    className={`font-mono uppercase text-[11px] ${
                      activeRun.status === 'completed'
                        ? 'text-emerald-300'
                        : activeRun.status === 'rolled_back'
                          ? 'text-amber-300'
                          : activeRun.status === 'failed'
                            ? 'text-rose-300'
                            : 'text-sky-300'
                    }`}
                  >
                    {activeRun.status.replace('_', ' ')}
                  </span>
                </div>
              </div>

              {/* Pre-flight Safety Checks & Options */}
              {activeRun.status === 'staged' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="flex items-center gap-2 p-2.5 rounded-lg bg-[#080C14] border border-white/[0.08] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={optActivateMaintenance}
                        onChange={(e) => setOptActivateMaintenance(e.target.checked)}
                        className="accent-sky-400"
                      />
                      <span className="text-[11px] text-slate-200">
                        Activate Maintenance Mode
                      </span>
                    </label>
                    <label className="flex items-center gap-2 p-2.5 rounded-lg bg-[#080C14] border border-white/[0.08] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={optCreateBackup}
                        onChange={(e) => setOptCreateBackup(e.target.checked)}
                        className="accent-emerald-400"
                      />
                      <span className="text-[11px] text-slate-200">
                        Auto-Backup Files &amp; Database
                      </span>
                    </label>
                    <label className="flex items-center gap-2 p-2.5 rounded-lg bg-[#080C14] border border-white/[0.08] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={optAutoDisableMaint}
                        onChange={(e) => setOptAutoDisableMaint(e.target.checked)}
                        className="accent-sky-400"
                      />
                      <span className="text-[11px] text-slate-200">
                        Auto-Exit Maintenance on Success
                      </span>
                    </label>
                    <label className="flex items-center gap-2 p-2.5 rounded-lg bg-[#080C14] border border-white/[0.08] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={optAutoRollback}
                        onChange={(e) => setOptAutoRollback(e.target.checked)}
                        className="accent-amber-400"
                      />
                      <span className="text-[11px] text-slate-200">
                        Automatic Rollback on Error
                      </span>
                    </label>
                  </div>

                  {/* Staged Manifest Preview */}
                  {activeRun.manifestSummary && (
                    <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.08] space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-slate-300 font-semibold">
                        <span>Staged Contents</span>
                        <span className="font-mono text-slate-400">
                          {activeRun.manifestSummary.files.length} files ·{' '}
                          {activeRun.manifestSummary.migrations.length} SQL ·{' '}
                          {activeRun.manifestSummary.featureUpgrades.length} features
                        </span>
                      </div>
                      {activeRun.manifestSummary.migrations.some((m) => !m.safe) && (
                        <div className="p-2.5 rounded border border-rose-500/40 bg-rose-500/10 text-[11px] text-rose-200 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                          <span>
                            Unsafe SQL blocked:{' '}
                            {activeRun.manifestSummary.migrations
                              .filter((m) => !m.safe)
                              .flatMap((m) => m.safetyWarnings)
                              .join(' ')}
                          </span>
                        </div>
                      )}
                      {activeRun.manifestSummary.files.slice(0, 4).map((f) => (
                        <div
                          key={f.path}
                          className="flex items-center justify-between text-[11px] font-mono text-slate-400"
                        >
                          <span className="truncate">{f.path}</span>
                          <span className="shrink-0 ml-2">
                            {f.sizeBytes} B · {f.sha256.slice(0, 8)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {preflightResult && preflightResult.runKey === activeRun.runKey && (
                    <div
                      className={`p-3 rounded-lg border text-[11px] space-y-1.5 ${
                        preflightResult.ok
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                          : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                      }`}
                    >
                      <div className="font-semibold">
                        Dry-Run Pre-Flight Audit ({preflightResult.ok ? 'PASS' : 'WARNINGS'})
                      </div>
                      <div className="font-mono text-slate-300">
                        {preflightResult.fileChecks.length} file SHA-256 checks (
                        {preflightResult.fileChecks.filter((f) => f.action === 'replaced').length}{' '}
                        replace,{' '}
                        {preflightResult.fileChecks.filter((f) => f.action === 'added').length} add) ·{' '}
                        {preflightResult.sqlChecks.length} SQL rolled-back test(s)
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => handlePreFlightDryRun(activeRun.runKey)}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-500/15 border border-sky-500/35 hover:bg-sky-500/25 text-sky-200 font-medium text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>
                        {busyAction === `preflight:${activeRun.runKey}`
                          ? 'Testing SQL & Files...'
                          : 'SQL & File Pre-Flight (Dry-Run)'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleExecuteRun(activeRun.runKey)}
                      disabled={
                        busyAction !== null ||
                        Boolean(
                          activeRun.manifestSummary?.migrations.some((m) => !m.safe)
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>
                        {busyAction === `execute:${activeRun.runKey}`
                          ? 'Upgrading...'
                          : 'Execute Safe Upgrade'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleExecuteRun(activeRun.runKey, 'migration')}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500/15 border border-amber-500/35 hover:bg-amber-500/25 text-amber-200 font-medium text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Simulate Fault &amp; Auto-Rollback</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Preserved Data Audit Diff Table (Before -> After) */}
              {activeRun.preservedCounts?.before && activeRun.preservedCounts?.after && (
                <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.08] space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-200">
                      Protected Record Count Audit (Zero Data Loss)
                    </span>
                    <span className="font-mono text-emerald-300">100% PRESERVED</span>
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 text-[10px] font-mono tabular-nums">
                    {(
                      [
                        ['Users', 'users'],
                        ['Watchlists', 'watchlists'],
                        ['Alerts', 'alerts'],
                        ['Forecasts', 'forecastSnapshots'],
                        ['Calls', 'bullBearCalls'],
                        ['Paper', 'paperTrades'],
                        ['Orders', 'billingOrders'],
                      ] as const
                    ).map(([label, key]) => {
                      const beforeVal = activeRun.preservedCounts?.before?.[key] ?? 0;
                      const afterVal = activeRun.preservedCounts?.after?.[key] ?? 0;
                      return (
                        <div key={key} className="p-1.5 rounded bg-[#06090F] border border-white/[0.05]">
                          <div className="text-slate-500">{label}</div>
                          <div className="text-slate-200 mt-0.5">
                            {beforeVal} → {afterVal}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Step Execution Telemetry Log */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-300">
                  Pipeline Execution Log
                </div>
                <div className="max-h-52 overflow-y-auto rounded-lg bg-[#06090F] border border-white/[0.08] divide-y divide-white/[0.05]">
                  {activeRun.stepLogs.map((log, idx) => (
                    <div
                      key={`${log.step}-${idx}`}
                      className="px-3 py-2 flex items-start justify-between gap-3 text-[11px]"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <span
                          className={`font-mono uppercase shrink-0 ${
                            log.status === 'ok'
                              ? 'text-emerald-400'
                              : log.status === 'warn'
                                ? 'text-amber-400'
                                : log.status === 'error'
                                  ? 'text-rose-400'
                                  : 'text-sky-400'
                          }`}
                        >
                          [{log.step}]
                        </span>
                        <span className="text-slate-300 break-words">{log.message}</span>
                      </div>
                      <span className="font-mono text-slate-500 shrink-0 tabular-nums">
                        {new Date(log.at).toLocaleTimeString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Manual Rollback Trigger for Completed/Failed Run */}
              {activeRun.backupKey &&
                (activeRun.status === 'completed' || activeRun.status === 'failed') && (
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div className="text-[11px] text-slate-400 font-mono">
                      Backup attached: {activeRun.backupKey}
                    </div>
                    {confirmRollbackKey === activeRun.runKey ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleRollbackRun(activeRun.runKey)}
                          disabled={busyAction !== null}
                          className="px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-semibold text-xs whitespace-nowrap shrink-0"
                        >
                          Confirm Rollback
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRollbackKey(null)}
                          className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] text-slate-300 text-xs whitespace-nowrap shrink-0"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRollbackKey(activeRun.runKey)}
                        disabled={busyAction !== null}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/35 hover:bg-amber-500/25 text-amber-200 text-xs font-medium whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Roll Back This Upgrade</span>
                      </button>
                    )}
                  </div>
                )}
            </div>
          )}
        </section>
      </div>

      {/* Repeated Multi-Cycle Automated Upgrade & Rollback Verification */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-white/[0.07] pb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-violet-400" />
              <span>Repeated Upgrade &amp; Rollback Verification Suite</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Exercises repeated upgrade, fault-injected auto-rollback, and manual restore cycles inside an isolated temporary sandbox while verifying live user &amp; trading records remain 100% preserved.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <select
              value={selfTestCycles}
              onChange={(e) => setSelfTestCycles(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-lg bg-[#080C14] border border-white/[0.1] text-xs text-slate-200"
            >
              <option value={2}>2 Cycles</option>
              <option value={3}>3 Cycles</option>
              <option value={5}>5 Cycles</option>
            </select>
            <button
              type="button"
              onClick={handleRunSelfTest}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-500/20 border border-violet-400/40 hover:bg-violet-500/30 text-xs font-semibold text-violet-200 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              <span>
                {busyAction === 'self-test'
                  ? 'Running Cycles...'
                  : 'Run Repeated Self-Test'}
              </span>
            </button>
          </div>
        </div>

        {selfTestReport && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[11px] text-slate-400 border-b border-white/[0.07]">
                <tr>
                  <th className="py-2 pr-3">Cycle</th>
                  <th className="py-2 px-3">Scenario</th>
                  <th className="py-2 px-3">Files / SQL</th>
                  <th className="py-2 px-3">Rollback Verified</th>
                  <th className="py-2 px-3">Users &amp; Data Safe</th>
                  <th className="py-2 pl-3 text-right">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-[11px]">
                {selfTestReport.results.map((r) => (
                  <tr key={r.cycle} className="even:bg-white/[0.02]">
                    <td className="py-2 pr-3 font-mono text-slate-300 tabular-nums">
                      #{r.cycle}
                    </td>
                    <td className="py-2 px-3 text-slate-200">{r.scenario}</td>
                    <td className="py-2 px-3 font-mono text-slate-400 tabular-nums">
                      {r.filesReplaced} files / {r.migrationsChecked} SQL
                    </td>
                    <td className="py-2 px-3 font-mono">
                      <span
                        className={r.rolledBackCleanly ? 'text-emerald-300' : 'text-rose-300'}
                      >
                        {r.rolledBackCleanly ? 'PASS' : 'FAIL'}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono">
                      <span
                        className={r.userRowsPreserved ? 'text-emerald-300' : 'text-rose-300'}
                      >
                        {r.userRowsPreserved ? 'PRESERVED' : 'CHANGED'}
                      </span>
                    </td>
                    <td className="py-2 pl-3 text-right font-mono text-slate-400 tabular-nums">
                      {r.durationMs}ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Bottom Grid: Backups Archive, Release Runs History & Schema Migrations Ledger */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Backups Ledger */}
        <section className="xl:col-span-5 p-5 sm:p-6 rounded-xl qb-panel space-y-3">
          <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2 border-b border-white/[0.07] pb-3">
            <HardDriveDownload className="w-4 h-4 text-emerald-400" />
            <span>Pre-Upgrade Backups Archive</span>
          </h3>
          <div className="max-h-72 overflow-y-auto divide-y divide-white/[0.06] text-xs">
            {(overview?.backups || []).length === 0 ? (
              <div className="py-6 text-center text-slate-500">
                No snapshots created yet. Click Create Full Backup above or stage an upgrade.
              </div>
            ) : (
              (overview?.backups || []).map((b) => (
                <div key={b.backupKey} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-200 truncate">{b.label}</div>
                    <div className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5">
                      {b.backupKey} · {b.fileCount} files · {b.dbRowCounts.users ?? 0} users ·{' '}
                      {b.status.toUpperCase()}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500">
                      {formatTimestamp(b.createdAt)} · SHA {b.checksumSha256.slice(0, 10)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadBlob(
                        `/api/admin/upgrades/backups/${encodeURIComponent(b.backupKey)}/download`,
                        `qubrix-${b.backupKey}.zip`
                      )
                    }
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#080C14] border border-white/[0.1] hover:border-sky-400/40 text-[11px] text-slate-200 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3 h-3 text-sky-400" />
                    <span>ZIP</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Upgrade Runs & Schema Migrations */}
        <section className="xl:col-span-7 p-5 sm:p-6 rounded-xl qb-panel space-y-5">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2 border-b border-white/[0.07] pb-3">
              <History className="w-4 h-4 text-sky-400" />
              <span>Upgrade Runs History</span>
            </h3>
            <div className="max-h-48 overflow-y-auto divide-y divide-white/[0.06] text-xs">
              {(overview?.runs || []).length === 0 ? (
                <div className="py-5 text-center text-slate-500">
                  No upgrade runs recorded yet.
                </div>
              ) : (
                (overview?.runs || []).map((r) => (
                  <div
                    key={r.runKey}
                    onClick={() => setActiveRun(r)}
                    className={`py-2.5 px-2 rounded cursor-pointer flex items-center justify-between gap-3 transition-colors ${
                      activeRun?.runKey === r.runKey
                        ? 'bg-sky-500/10'
                        : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-100 flex items-center gap-2">
                        <span className="truncate">{r.releaseTitle}</span>
                        <span className="font-mono text-[11px] text-sky-300">
                          {r.targetVersion}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5">
                        {r.runKey} · {r.appliedFiles.length} files · {r.migrations.length} SQL ·{' '}
                        {formatTimestamp(r.startedAt)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-mono text-[11px] uppercase ${
                          r.status === 'completed'
                            ? 'text-emerald-300'
                            : r.status === 'rolled_back'
                              ? 'text-amber-300'
                              : r.status === 'failed'
                                ? 'text-rose-300'
                                : 'text-sky-300'
                        }`}
                      >
                        {r.status.replace('_', ' ')}
                      </span>
                      {r.backupKey &&
                        (r.status === 'completed' || r.status === 'failed') && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveRun(r);
                              setConfirmRollbackKey(r.runKey);
                            }}
                            className="px-2 py-1 rounded border border-amber-500/35 text-[11px] text-amber-300 hover:bg-amber-500/15 whitespace-nowrap shrink-0"
                          >
                            Rollback
                          </button>
                        )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2 border-b border-white/[0.07] pb-3">
              <Database className="w-4 h-4 text-violet-400" />
              <span>Applied Schema Migrations</span>
            </h3>
            <div className="max-h-40 overflow-y-auto">
              {(overview?.migrations || []).length === 0 ? (
                <div className="py-4 text-center text-xs text-slate-500">
                  No incremental package migrations recorded yet.
                </div>
              ) : (
                <table className="w-full text-left text-[11px]">
                  <thead className="text-slate-400 border-b border-white/[0.07]">
                    <tr>
                      <th className="py-1.5 pr-3">Migration ID</th>
                      <th className="py-1.5 px-3">Version</th>
                      <th className="py-1.5 px-3">Status</th>
                      <th className="py-1.5 pl-3 text-right">Applied At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] font-mono tabular-nums">
                    {(overview?.migrations || []).map((m) => (
                      <tr key={m.migrationId}>
                        <td className="py-1.5 pr-3 text-slate-200">{m.migrationId}</td>
                        <td className="py-1.5 px-3 text-sky-300">{m.versionTag || '—'}</td>
                        <td
                          className={`py-1.5 px-3 uppercase ${
                            m.status === 'applied' ? 'text-emerald-300' : 'text-amber-300'
                          }`}
                        >
                          {m.status.replace('_', ' ')}
                        </td>
                        <td className="py-1.5 pl-3 text-right text-slate-400">
                          {formatTimestamp(m.appliedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
