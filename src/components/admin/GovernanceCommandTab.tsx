import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Lock,
  Plus,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Slash,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useAccessControl } from '../../context/AccessControlContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import { CANONICAL_FEATURES } from '../../types/access.ts';
import {
  type ApprovalCategory,
  type GovernanceApprovalRequestDto,
  type GovernanceOverviewDto,
  getSeniorityLabel,
} from '../../types/governance.ts';
import { formatTimestamp } from '../../utils/format.ts';

interface GovernanceCommandTabProps {
  onControlsUpdated?: () => void;
}

const STATUS_STYLES: Record<string, string> = {
  pending: 'bg-amber-500/15 text-amber-300 border-amber-400/35',
  approved: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35',
  executed: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35',
  rejected: 'bg-rose-500/15 text-rose-300 border-rose-400/35',
  cancelled: 'bg-slate-500/15 text-slate-300 border-slate-400/25',
  failed: 'bg-rose-500/20 text-rose-200 border-rose-400/45',
};

export const GovernanceCommandTab: React.FC<GovernanceCommandTabProps> = ({
  onControlsUpdated,
}) => {
  const { getToken } = useAuth();
  const { refreshAccess } = useAccessControl();

  const [data, setData] = useState<GovernanceOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Editable emergency copy & policy drafts
  const [closedTitle, setClosedTitle] = useState('Platform Temporarily Closed');
  const [closedMessage, setClosedMessage] = useState('');
  const [closedEta, setClosedEta] = useState('');
  const [signalsReason, setSignalsReason] = useState('');
  const [minApprovalLevel, setMinApprovalLevel] = useState(70);
  const [requiredApprovers, setRequiredApprovers] = useState(1);
  const [requireSeniorApproval, setRequireSeniorApproval] = useState(true);

  // Double-confirm modal for emergency switches
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    tone: 'danger' | 'warn' | 'safe';
    patch: Record<string, unknown>;
  } | null>(null);
  const [confirmReason, setConfirmReason] = useState('');

  // Approval Queue UI
  const [reqFilter, setReqFilter] = useState<'pending' | 'executed' | 'rejected' | 'all'>('pending');
  const [reviewComments, setReviewComments] = useState<Record<number, string>>({});

  // Request Change modal
  const [newReqOpen, setNewReqOpen] = useState(false);
  const [reqCategory, setReqCategory] = useState<ApprovalCategory>('feature_toggle');
  const [reqFeatureKey, setReqFeatureKey] = useState<string>(CANONICAL_FEATURES[0]?.key || '');
  const [reqFeatureMode, setReqFeatureMode] = useState<'everyone_on' | 'package_controlled' | 'global_off'>('global_off');
  const [reqTitle, setReqTitle] = useState('');
  const [reqReason, setReqReason] = useState('');
  const [reqDeptSlug, setReqDeptSlug] = useState('executive');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/governance/overview', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      const next = json as GovernanceOverviewDto;
      setData(next);
      setClosedTitle(next.controls.siteClosedTitle);
      setClosedMessage(next.controls.siteClosedMessage);
      setClosedEta(next.controls.siteClosedEta);
      setSignalsReason(next.controls.signalsPausedReason);
      setMinApprovalLevel(next.controls.minApprovalHierarchyLevel);
      setRequiredApprovers(next.controls.requiredApproverCount);
      setRequireSeniorApproval(next.controls.requireSeniorApprovalForChanges);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load governance controls.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const applyPatch = async (patch: Record<string, unknown>, reason?: string, label?: string) => {
    setBusyKey(label || 'controls');
    setNotice(null);
    setErrorMsg(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/governance/controls', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ ...patch, reason: reason || '' }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      if (json.pendingApproval) {
        setNotice(
          `Submitted for senior approval (${json.request?.requestCode || 'pending'}). A higher-level reviewer must approve before this takes effect.`
        );
      } else {
        setNotice('Platform governance controls updated and enforced immediately.');
        await refreshAccess().catch(() => undefined);
        onControlsUpdated?.();
      }
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update controls.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleReview = async (
    req: GovernanceApprovalRequestDto,
    decision: 'approved' | 'rejected'
  ) => {
    setBusyKey(`review-${req.id}`);
    setNotice(null);
    setErrorMsg(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/governance/requests/${req.id}/review`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          decision,
          comment: reviewComments[req.id] || '',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      const status = json.request?.status;
      setNotice(
        decision === 'rejected'
          ? `Rejected ${req.requestCode}. No system change was executed.`
          : status === 'executed'
            ? `Approved and executed ${req.requestCode} live across the platform.`
            : `Recorded approval vote on ${req.requestCode} (${json.request?.approvedCount}/${json.request?.requiredApprovals}).`
      );
      await refreshAccess().catch(() => undefined);
      onControlsUpdated?.();
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Review action failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCancelRequest = async (req: GovernanceApprovalRequestDto) => {
    setBusyKey(`cancel-${req.id}`);
    setNotice(null);
    setErrorMsg(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/governance/requests/${req.id}/cancel`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setNotice(`Cancelled ${req.requestCode}.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to cancel request.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateRequest = async () => {
    setBusyKey('create-req');
    setNotice(null);
    setErrorMsg(null);
    try {
      const token = await getToken();
      let actionType = 'custom.change';
      let targetKey = 'system';
      let proposedPayload: Record<string, unknown> = {};
      let title = reqTitle.trim();

      if (reqCategory === 'feature_toggle') {
        actionType = 'feature.set_mode';
        targetKey = reqFeatureKey;
        proposedPayload = { featureKey: reqFeatureKey, globalMode: reqFeatureMode };
        if (!title) title = `Set feature "${reqFeatureKey}" to ${reqFeatureMode}`;
      } else if (reqCategory === 'signals_control') {
        actionType = 'platform.update_controls';
        targetKey = 'signals_kill_switch';
        proposedPayload = {
          signalsKillSwitch: !(data?.controls.signalsKillSwitch),
          signalsPausedReason: reqReason.trim(),
        };
        if (!title) {
          title = data?.controls.signalsKillSwitch
            ? 'Resume automated trading signals'
            : 'Engage Full Signals Off kill-switch';
        }
      } else if (reqCategory === 'kill_switch') {
        actionType = 'platform.update_controls';
        targetKey = 'site_closed';
        proposedPayload = {
          siteClosed: !(data?.controls.siteClosed),
          siteClosedMessage: reqReason.trim() || undefined,
        };
        if (!title) {
          title = data?.controls.siteClosed ? 'Reopen full platform site' : 'Close entire platform site';
        }
      } else if (reqCategory === 'security_mode') {
        actionType = 'platform.update_controls';
        targetKey = 'high_security_mode';
        proposedPayload = { highSecurityMode: !(data?.controls.highSecurityMode) };
        if (!title) {
          title = data?.controls.highSecurityMode
            ? 'Disable High Security Lockdown'
            : 'Enable High Security Lockdown Mode';
        }
      }

      if (title.length < 3) {
        throw new Error('Please enter a short descriptive title for the change request.');
      }

      const res = await siteFetch('/api/governance/requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          category: reqCategory,
          actionType,
          targetKey,
          title,
          reason: reqReason.trim(),
          departmentSlug: reqDeptSlug,
          proposedPayload,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setNewReqOpen(false);
      setReqTitle('');
      setReqReason('');
      setNotice(`Submitted approval request ${json.request?.requestCode}. Waiting for senior review.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create request.');
    } finally {
      setBusyKey(null);
    }
  };

  const filteredRequests = useMemo(() => {
    const all = data?.requests || [];
    if (reqFilter === 'all') return all;
    if (reqFilter === 'executed') return all.filter((r) => r.status === 'executed' || r.status === 'approved');
    if (reqFilter === 'rejected') return all.filter((r) => r.status === 'rejected' || r.status === 'cancelled' || r.status === 'failed');
    return all.filter((r) => r.status === 'pending');
  }, [data, reqFilter]);

  const controls = data?.controls;
  const authInfo = data?.currentUserAuthority;

  return (
    <div className="space-y-5">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5 rounded-xl qb-panel border border-white/[0.08]">
        <div>
          <h2 className="text-sm sm:text-base font-semibold text-slate-100 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
            Emergency Kill-Switch, High Security &amp; Senior Approvals
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 max-w-3xl">
            Immediately shut down the platform or halt all automated trading signals, enforce High Security Mode, and govern employee changes with senior maker–checker approval.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {authInfo && (
            <span className="px-2.5 py-1 rounded-md border border-sky-400/30 bg-sky-500/10 text-[11px] font-mono text-sky-300">
              {getSeniorityLabel(authInfo.effectiveHierarchyLevel)}
            </span>
          )}
          <button
            type="button"
            onClick={() => setNewReqOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 hover:bg-sky-500/25 text-xs font-semibold text-sky-200 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Request Change
          </button>
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-slate-200 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-400/35 text-xs text-emerald-200 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            {notice}
          </span>
          <button onClick={() => setNotice(null)} className="text-emerald-300 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="px-4 py-2.5 rounded-lg bg-rose-500/10 border border-rose-400/35 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            {errorMsg}
          </span>
          <button onClick={() => setErrorMsg(null)} className="text-rose-300 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3 Primary Emergency Control Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 1. Full Site Close */}
        <div
          className={`p-5 rounded-xl border transition-colors flex flex-col justify-between gap-4 ${
            controls?.siteClosed
              ? 'bg-rose-950/30 border-rose-500/50'
              : 'qb-panel border-white/[0.08]'
          }`}
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div
                  className={`p-2 rounded-lg ${
                    controls?.siteClosed
                      ? 'bg-rose-500/25 text-rose-300'
                      : 'bg-white/[0.06] text-slate-300'
                  }`}
                >
                  <Power className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">Full Site Shutdown</h3>
                  <p className="text-[11px] text-slate-400">Locks out all non-admin visitors</p>
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold border ${
                  controls?.siteClosed
                    ? 'bg-rose-500/25 text-rose-200 border-rose-400/40'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                }`}
              >
                {controls?.siteClosed ? 'CLOSED' : 'LIVE'}
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <input
                type="text"
                value={closedTitle}
                onChange={(e) => setClosedTitle(e.target.value)}
                placeholder="Closure headline"
                className="w-full px-3 py-1.5 rounded-lg bg-[#080C14] border border-white/[0.1] text-slate-100 focus:outline-none focus:border-sky-400/50"
              />
              <textarea
                rows={2}
                value={closedMessage}
                onChange={(e) => setClosedMessage(e.target.value)}
                placeholder="Notice displayed to members when site is closed"
                className="w-full px-3 py-1.5 rounded-lg bg-[#080C14] border border-white/[0.1] text-slate-100 focus:outline-none focus:border-sky-400/50 resize-none"
              />
              <input
                type="text"
                value={closedEta}
                onChange={(e) => setClosedEta(e.target.value)}
                placeholder="Optional reopen ETA (e.g., Dec 27, 14:00 UTC)"
                className="w-full px-3 py-1.5 rounded-lg bg-[#080C14] border border-white/[0.1] text-slate-100 focus:outline-none focus:border-sky-400/50"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={busyKey !== null || !controls}
              onClick={() => {
                const next = !controls?.siteClosed;
                setConfirmReason('');
                setConfirmModal({
                  title: next ? 'Close Entire Platform?' : 'Reopen Platform Site?',
                  description: next
                    ? 'Non-admin members will immediately be locked out and shown your closure notice. Admins retain access to reopen anytime.'
                    : 'Members will regain full access to Qubrix immediately.',
                  confirmLabel: next ? 'Close Site Now' : 'Reopen Site',
                  tone: next ? 'danger' : 'safe',
                  patch: {
                    siteClosed: next,
                    siteClosedTitle: closedTitle,
                    siteClosedMessage: closedMessage,
                    siteClosedEta: closedEta,
                    ...(next ? { signalsKillSwitch: true, signalsPausedReason: 'Site closed by administrator.' } : {}),
                  },
                });
              }}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                controls?.siteClosed
                  ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200'
                  : 'bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200'
              }`}
            >
              {controls?.siteClosed ? 'Reopen Platform' : 'Close Site + Signals Off'}
            </button>
          </div>
        </div>

        {/* 2. Full Signals Off Kill-Switch */}
        <div
          className={`p-5 rounded-xl border transition-colors flex flex-col justify-between gap-4 ${
            controls?.signalsKillSwitch
              ? 'bg-amber-950/25 border-amber-500/50'
              : 'qb-panel border-white/[0.08]'
          }`}
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div
                  className={`p-2 rounded-lg ${
                    controls?.signalsKillSwitch
                      ? 'bg-amber-500/25 text-amber-300'
                      : 'bg-white/[0.06] text-slate-300'
                  }`}
                >
                  <Slash className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">Full Signals Kill-Switch</h3>
                  <p className="text-[11px] text-slate-400">
                    Halts new signals, Telegram &amp; TP/SL alerts
                  </p>
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold border ${
                  controls?.signalsKillSwitch
                    ? 'bg-amber-500/25 text-amber-200 border-amber-400/40'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                }`}
              >
                {controls?.signalsKillSwitch ? 'OFF / HALTED' : 'ACTIVE'}
              </span>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              When engaged, the server immediately stops creating new Bull/Bear or Alpha calls, freezes the Telegram delivery queue, pauses scheduled broadcasts, and syncs Telegram Emergency Stop.
            </p>

            <textarea
              rows={2}
              value={signalsReason}
              onChange={(e) => setSignalsReason(e.target.value)}
              placeholder="Optional reason (e.g., Extreme volatility pause / API maintenance)"
              className="w-full px-3 py-1.5 rounded-lg bg-[#080C14] border border-white/[0.1] text-xs text-slate-100 focus:outline-none focus:border-amber-400/50 resize-none"
            />
          </div>

          <button
            type="button"
            disabled={busyKey !== null || !controls}
            onClick={() => {
              const next = !controls?.signalsKillSwitch;
              setConfirmReason(signalsReason);
              setConfirmModal({
                title: next ? 'Turn Off All Signals?' : 'Resume Signal Engine?',
                description: next
                  ? 'All automated signal creation, TP/SL hit alerts, scheduled Telegram posts, and queue dispatches will stop immediately.'
                  : 'Automated signal generation and Telegram delivery workers will resume.',
                confirmLabel: next ? 'Halt All Signals' : 'Resume Signals',
                tone: next ? 'warn' : 'safe',
                patch: {
                  signalsKillSwitch: next,
                  signalsPausedReason: signalsReason,
                },
              });
            }}
            className={`w-full py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
              controls?.signalsKillSwitch
                ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200'
                : 'bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200'
            }`}
          >
            {controls?.signalsKillSwitch ? 'Turn Signals Back On' : 'Turn All Signals Off'}
          </button>
        </div>

        {/* 3. High Security Lockdown & Approval Policy */}
        <div
          className={`p-5 rounded-xl border transition-colors flex flex-col justify-between gap-4 ${
            controls?.highSecurityMode
              ? 'bg-indigo-950/30 border-indigo-400/50'
              : 'qb-panel border-white/[0.08]'
          }`}
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div
                  className={`p-2 rounded-lg ${
                    controls?.highSecurityMode
                      ? 'bg-indigo-500/25 text-indigo-300'
                      : 'bg-white/[0.06] text-slate-300'
                  }`}
                >
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">High Security Lockdown</h3>
                  <p className="text-[11px] text-slate-400">Dual-control &amp; strict senior approvals</p>
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold border ${
                  controls?.highSecurityMode
                    ? 'bg-indigo-500/25 text-indigo-200 border-indigo-400/40'
                    : 'bg-slate-500/15 text-slate-300 border-slate-400/25'
                }`}
              >
                {controls?.highSecurityMode ? 'LOCKED' : 'STANDARD'}
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-slate-300">Require senior approval for employee changes</span>
                <input
                  type="checkbox"
                  checked={requireSeniorApproval}
                  onChange={(e) => setRequireSeniorApproval(e.target.checked)}
                  className="accent-indigo-500 w-4 h-4"
                />
              </label>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Min Approver Seniority Level</span>
                  <span className="font-mono font-bold text-indigo-300">L{minApprovalLevel}+</span>
                </div>
                <input
                  type="range"
                  min={30}
                  max={100}
                  step={5}
                  value={minApprovalLevel}
                  onChange={(e) => setMinApprovalLevel(Number(e.target.value))}
                  className="w-full accent-indigo-500"
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-400">Required Senior Approvers</span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRequiredApprovers(n)}
                      className={`px-2.5 py-1 rounded border font-mono text-[11px] font-semibold ${
                        requiredApprovers === n
                          ? 'bg-indigo-500/30 border-indigo-400/50 text-indigo-100'
                          : 'bg-white/[0.03] border-white/[0.1] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busyKey !== null || !controls}
              onClick={() =>
                void applyPatch(
                  {
                    requireSeniorApprovalForChanges: requireSeniorApproval,
                    minApprovalHierarchyLevel: minApprovalLevel,
                    requiredApproverCount: requiredApprovers,
                  },
                  'Updated senior approval policy',
                  'policy'
                )
              }
              className="flex-1 py-2 px-3 rounded-lg border border-white/[0.14] bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-slate-200 transition-colors"
            >
              Save Policy
            </button>
            <button
              type="button"
              disabled={busyKey !== null || !controls}
              onClick={() => {
                const next = !controls?.highSecurityMode;
                setConfirmReason('');
                setConfirmModal({
                  title: next ? 'Activate High Security Mode?' : 'Exit High Security Mode?',
                  description: next
                    ? 'Enforces strict dual-control (minimum 2 senior approvals) on critical changes and blocks direct feature/RBAC edits by non-root staff.'
                    : 'Returns approval thresholds to the standard configured policy.',
                  confirmLabel: next ? 'Enable Lockdown' : 'Disable Lockdown',
                  tone: next ? 'warn' : 'safe',
                  patch: {
                    highSecurityMode: next,
                    requireSeniorApprovalForChanges: next ? true : requireSeniorApproval,
                    minApprovalHierarchyLevel: next ? Math.max(80, minApprovalLevel) : minApprovalLevel,
                    requiredApproverCount: next ? Math.max(2, requiredApprovers) : requiredApprovers,
                  },
                });
              }}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                controls?.highSecurityMode
                  ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200'
                  : 'bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/45 text-indigo-100'
              }`}
            >
              {controls?.highSecurityMode ? 'Disable Lockdown' : 'Enable Lockdown'}
            </button>
          </div>
        </div>
      </div>

      {/* Last emergency action stamp */}
      {controls?.lastEmergencyActionAt && (
        <div className="px-4 py-2 rounded-lg bg-white/[0.02] border border-white/[0.06] text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
          <span>
            Last governance / emergency change:{' '}
            <span className="text-slate-200 font-mono">{formatTimestamp(controls.lastEmergencyActionAt)}</span>
          </span>
          <span>
            Actor: <span className="text-sky-300 font-mono">{controls.lastEmergencyActionBy || 'system'}</span>
          </span>
        </div>
      )}

      {/* Senior Approval Queue (Maker-Checker) */}
      <section className="p-5 rounded-xl qb-panel border border-white/[0.08] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-sky-400" />
              Senior Approval Queue (Maker–Checker)
              {(data?.pendingApprovalCount || 0) > 0 && (
                <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[10px] font-mono text-amber-200">
                  {data?.pendingApprovalCount} Pending
                </span>
              )}
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Self-approval is strictly blocked. Changes execute automatically once the required number of senior approvers sign off.
            </p>
          </div>

          <div className="flex items-center gap-1 bg-[#080C14] p-1 rounded-lg border border-white/[0.08]">
            {(['pending', 'executed', 'rejected', 'all'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setReqFilter(tab)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium capitalize transition-colors ${
                  reqFilter === tab
                    ? 'bg-sky-500/25 text-sky-200 border border-sky-400/35'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {filteredRequests.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            No {reqFilter === 'all' ? '' : reqFilter} approval requests right now.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredRequests.map((req) => {
              const isRequester = authInfo?.userId === req.requestedByUserId;
              const alreadyVoted = req.approvals.some((a) => a.userId === authInfo?.userId);
              const canAct =
                req.status === 'pending' &&
                !isRequester &&
                !alreadyVoted &&
                Boolean(
                  authInfo?.isRootAdmin ||
                    (authInfo?.canApprove &&
                      authInfo.effectiveHierarchyLevel >= req.requiredSeniorityLevel)
                );

              return (
                <div
                  key={req.id}
                  className="p-4 rounded-xl bg-[#080C14] border border-white/[0.08] space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-sky-300">
                          {req.requestCode}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-mono uppercase font-semibold ${
                            STATUS_STYLES[req.status] || STATUS_STYLES.pending
                          }`}
                        >
                          {req.status}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400 uppercase">
                          {req.category.replace(/_/g, ' ')}
                        </span>
                        {req.highSecuritySnapshot && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
                            HIGH SEC
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-semibold text-slate-100">{req.title}</h4>
                      <p className="text-[11px] text-slate-400">
                        Requested by{' '}
                        <span className="text-slate-200 font-medium">{req.requestedByEmail}</span>{' '}
                        (L{req.requesterHierarchyLevel} · {req.requesterDepartmentSlug}) · Needs{' '}
                        <span className="text-amber-300 font-mono">
                          L{req.requiredSeniorityLevel}+
                        </span>{' '}
                        ({req.approvedCount}/{req.requiredApprovals} approvals) ·{' '}
                        {formatTimestamp(req.createdAt)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] font-mono">
                      <Clock className="w-3.5 h-3.5 text-slate-500" />
                      <span className="text-slate-300">
                        {req.approvedCount}/{req.requiredApprovals} Signed
                      </span>
                    </div>
                  </div>

                  {req.reason && (
                    <p className="text-xs text-slate-300 bg-white/[0.03] border border-white/[0.06] rounded-lg px-3 py-2">
                      Reason: {req.reason}
                    </p>
                  )}

                  {/* Proposed Diff Preview */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-lg bg-white/[0.02] border border-white/[0.06] p-2.5 overflow-x-auto">
                      <div className="text-[10px] uppercase font-semibold text-slate-500 mb-1">
                        Before Snapshot
                      </div>
                      <pre className="font-mono text-slate-400 whitespace-pre-wrap break-all">
                        {JSON.stringify(req.beforeSnapshot, null, 2)}
                      </pre>
                    </div>
                    <div className="rounded-lg bg-sky-500/[0.05] border border-sky-400/20 p-2.5 overflow-x-auto">
                      <div className="text-[10px] uppercase font-semibold text-sky-400 mb-1">
                        Proposed Change ({req.actionType})
                      </div>
                      <pre className="font-mono text-sky-100 whitespace-pre-wrap break-all">
                        {JSON.stringify(req.proposedPayload, null, 2)}
                      </pre>
                    </div>
                  </div>

                  {req.approvals.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {req.approvals.map((a, idx) => (
                        <span
                          key={`${a.userId}-${idx}`}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] ${
                            a.decision === 'approved'
                              ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-200'
                              : 'bg-rose-500/10 border-rose-400/30 text-rose-200'
                          }`}
                        >
                          {a.decision === 'approved' ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <XCircle className="w-3 h-3" />
                          )}
                          {a.email} (L{a.hierarchyLevel})
                          {a.comment ? ` — "${a.comment}"` : ''}
                        </span>
                      ))}
                    </div>
                  )}

                  {req.executionError && (
                    <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-400/30 rounded px-3 py-1.5">
                      Execution error: {req.executionError}
                    </div>
                  )}

                  {req.status === 'pending' && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={reviewComments[req.id] || ''}
                        onChange={(e) =>
                          setReviewComments((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="Optional senior review comment..."
                        className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-white/[0.03] border border-white/[0.1] text-xs text-slate-100 focus:outline-none focus:border-sky-400/50"
                      />
                      {isRequester ? (
                        <>
                          <span className="text-[11px] text-amber-300 font-medium px-2">
                            No Self-Approval
                          </span>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void handleCancelRequest(req)}
                            className="px-3 py-1.5 rounded-lg border border-white/[0.14] bg-white/[0.05] hover:bg-white/[0.1] text-xs text-slate-200"
                          >
                            Cancel
                          </button>
                        </>
                      ) : canAct ? (
                        <>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void handleReview(req, 'rejected')}
                            className="px-3 py-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 hover:bg-rose-500/25 text-xs font-semibold text-rose-200"
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void handleReview(req, 'approved')}
                            className="px-3 py-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/20 hover:bg-emerald-500/30 text-xs font-semibold text-emerald-100"
                          >
                            Approve &amp; Execute
                          </button>
                        </>
                      ) : (
                        <span className="text-[11px] text-slate-400 px-2">
                          {alreadyVoted
                            ? 'Decision recorded'
                            : `Requires L${req.requiredSeniorityLevel}+ approver`}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Governance Audit Trail */}
      <section className="p-5 rounded-xl qb-panel border border-white/[0.08] space-y-3">
        <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          Security &amp; Governance Audit Log
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">Time</th>
                <th className="py-2 pr-3">Actor</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Target</th>
                <th className="py-2">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {(data?.auditLogs || []).slice(0, 20).map((log) => (
                <tr key={log.id} className="hover:bg-white/[0.02]">
                  <td className="py-2 pr-3 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                    {formatTimestamp(log.createdAt)}
                  </td>
                  <td className="py-2 pr-3 text-slate-200 whitespace-nowrap">{log.actorEmail}</td>
                  <td className="py-2 pr-3 font-mono text-[11px] text-sky-300 whitespace-nowrap">
                    {log.action}
                  </td>
                  <td className="py-2 pr-3 text-slate-300 whitespace-nowrap">{log.target}</td>
                  <td className="py-2 text-slate-400 max-w-md truncate">{log.details}</td>
                </tr>
              ))}
              {(!data?.auditLogs || data.auditLogs.length === 0) && (
                <tr>
                  <td colSpan={5} className="py-5 text-center text-slate-500">
                    No governance events recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Emergency Confirm Modal */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0A101A] border border-white/[0.14] p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-base font-semibold text-slate-100">{confirmModal.title}</h3>
              <button
                onClick={() => setConfirmModal(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{confirmModal.description}</p>
            <input
              type="text"
              value={confirmReason}
              onChange={(e) => setConfirmReason(e.target.value)}
              placeholder="Audit reason (recommended)"
              className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-xs text-slate-100 focus:outline-none focus:border-sky-400/50"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-3.5 py-2 rounded-lg border border-white/[0.12] text-xs text-slate-300 hover:bg-white/[0.06]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const m = confirmModal;
                  setConfirmModal(null);
                  void applyPatch(m.patch, confirmReason, 'modal-confirm');
                }}
                className={`px-4 py-2 rounded-lg text-xs font-semibold ${
                  confirmModal.tone === 'danger'
                    ? 'bg-rose-500 hover:bg-rose-400 text-white'
                    : confirmModal.tone === 'warn'
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                }`}
              >
                {confirmModal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Change Request Modal */}
      {newReqOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#0A101A] border border-white/[0.14] p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-100">
                  Submit Senior Approval Request
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Request permission to turn on/off any feature, signal engine, or platform setting.
                </p>
              </div>
              <button onClick={() => setNewReqOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-slate-400">Change Category</span>
                  <select
                    value={reqCategory}
                    onChange={(e) => setReqCategory(e.target.value as ApprovalCategory)}
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                  >
                    <option value="feature_toggle">Feature ON / OFF Toggle</option>
                    <option value="signals_control">Signals Kill-Switch</option>
                    <option value="kill_switch">Full Site Open / Close</option>
                    <option value="security_mode">High Security Lockdown</option>
                    <option value="custom">General / Custom Change</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Routing Department</span>
                  <select
                    value={reqDeptSlug}
                    onChange={(e) => setReqDeptSlug(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                  >
                    {(data?.departments || []).map((d) => (
                      <option key={d.slug} value={d.slug}>
                        {d.name} (L{d.minApprovalLevel}+)
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {reqCategory === 'feature_toggle' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-slate-400">Platform Feature</span>
                    <select
                      value={reqFeatureKey}
                      onChange={(e) => setReqFeatureKey(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                    >
                      {CANONICAL_FEATURES.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">Target State</span>
                    <select
                      value={reqFeatureMode}
                      onChange={(e) =>
                        setReqFeatureMode(
                          e.target.value as 'everyone_on' | 'package_controlled' | 'global_off'
                        )
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                    >
                      <option value="global_off">Turn OFF Globally</option>
                      <option value="package_controlled">Package Controlled</option>
                      <option value="everyone_on">Enable For Everyone</option>
                    </select>
                  </label>
                </div>
              )}

              <label className="space-y-1 block">
                <span className="text-slate-400">Request Title</span>
                <input
                  type="text"
                  value={reqTitle}
                  onChange={(e) => setReqTitle(e.target.value)}
                  placeholder="Optional (auto-generated for feature/kill-switch requests)"
                  className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-slate-400">Justification / Reason for Seniors</span>
                <textarea
                  rows={3}
                  value={reqReason}
                  onChange={(e) => setReqReason(e.target.value)}
                  placeholder="Explain why this change is needed and any expected impact..."
                  className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 resize-none"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewReqOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-white/[0.12] text-xs text-slate-300 hover:bg-white/[0.06]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyKey === 'create-req'}
                onClick={() => void handleCreateRequest()}
                className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold"
              >
                Submit for Approval
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
