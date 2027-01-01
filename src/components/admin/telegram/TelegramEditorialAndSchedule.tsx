import React, { useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  TELEGRAM_CATEGORIES,
  TELEGRAM_TEMPLATE_VARIABLES,
  TelegramApprovalRequestDto,
  TelegramCategory,
  TelegramDestinationDto,
  TelegramInlineButton,
  TelegramParseMode,
  TelegramScheduledMessageDto,
  TelegramTemplateDto,
} from '../../../types/telegram.ts';
import { formatTimestamp } from '../../../utils/format.ts';

interface ApiCallFn {
  (path: string, init?: RequestInit): Promise<Response>;
}

export const ApprovalsSection: React.FC<{
  requests: TelegramApprovalRequestDto[];
  destinations: TelegramDestinationDto[];
  apiFetch: ApiCallFn;
  onRefresh: () => Promise<void>;
  notify: (type: 'ok' | 'err', text: string) => void;
}> = ({ requests, destinations, apiFetch, onRefresh, notify }) => {
  const [busyId, setBusyId] = useState<number | 'sync' | null>(null);
  const [scheduleForId, setScheduleForId] = useState<number | null>(null);
  const [scheduleTime, setScheduleTime] = useState('');
  const [editingDraft, setEditingDraft] = useState<{
    id: number;
    title: string;
    content: string;
    category: TelegramCategory;
    sourceUrl: string;
    sourceName: string;
  } | null>(null);
  const [destSelection, setDestSelection] = useState<Record<number, number[]>>({});
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'SAVED_LATER'>('ALL');
  const [decisionNotes, setDecisionNotes] = useState<Record<number, string>>({});

  const toggleDest = (reqId: number, destId: number, fallback: number[]) => {
    const current = destSelection[reqId] ?? fallback;
    const next = current.includes(destId)
      ? current.filter((x) => x !== destId)
      : [...current, destId];
    setDestSelection({ ...destSelection, [reqId]: next });
  };

  const syncCatalysts = async () => {
    setBusyId('sync');
    try {
      const res = await apiFetch('/api/admin/telegram/approvals/sync-catalysts', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Sync failed');
      notify('ok', `Synced ${json.created} upcoming macro catalyst draft(s) into Pending Approval.`);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Sync failed');
    } finally {
      setBusyId(null);
    }
  };

  const decide = async (
    req: TelegramApprovalRequestDto,
    decision: 'approve_publish' | 'approve_schedule' | 'reject' | 'save_later'
  ) => {
    const chosenDests = destSelection[req.id] ?? req.proposedDestinationIds;
    setBusyId(req.id);
    try {
      const res = await apiFetch(`/api/admin/telegram/approvals/${req.id}/decide`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          destinationIds: chosenDests,
          decisionNote: (decisionNotes[req.id] || '').trim() || undefined,
          scheduledAtUtc: decision === 'approve_schedule' ? new Date(scheduleTime).toISOString() : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Approval action failed');
      notify('ok', `Decision "${decision.replace('_', ' ')}" recorded.`);
      setScheduleForId(null);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Decision failed');
    } finally {
      setBusyId(null);
    }
  };

  const saveEditedDraft = async () => {
    if (!editingDraft) return;
    try {
      const res = await apiFetch('/api/admin/telegram/drafts', {
        method: 'POST',
        body: JSON.stringify({
          id: editingDraft.id,
          title: editingDraft.title,
          content: editingDraft.content,
          category: editingDraft.category,
          sourceName: editingDraft.sourceName,
          sourceUrl: editingDraft.sourceUrl,
          submitForApproval: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save draft');
      notify('ok', 'Draft updated & returned to Pending Approval for fresh sign-off.');
      setEditingDraft(null);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Edit failed');
    }
  };

  const pendingCount = requests.filter((r) => r.status === 'PENDING_APPROVAL').length;
  const visibleRequests = statusFilter === 'ALL' ? requests : requests.filter((r) => r.status === statusFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
            News &amp; Announcement Approval Queue ({pendingCount} Pending)
          </h3>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            Strict human-in-the-loop gate: news, macro updates, AI summaries, and announcements never publish without explicit approval. Material edits reset approval.
          </p>
        </div>
        <button
          type="button"
          disabled={busyId === 'sync'}
          onClick={syncCatalysts}
          className="px-3.5 py-2 rounded-lg text-xs font-medium qb-subpanel hover:bg-slate-100 dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${busyId === 'sync' ? 'animate-spin' : ''}`} />
          Pull Macro Catalyst Drafts
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
        {(
          [
            { id: 'ALL', label: `All (${requests.length})` },
            { id: 'PENDING_APPROVAL', label: `Pending (${pendingCount})` },
            { id: 'APPROVED', label: `Approved (${requests.filter((r) => r.status === 'APPROVED').length})` },
            { id: 'SAVED_LATER', label: `Saved (${requests.filter((r) => r.status === 'SAVED_LATER').length})` },
            { id: 'REJECTED', label: `Rejected (${requests.filter((r) => r.status === 'REJECTED').length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`px-2.5 py-1 rounded-md border transition-colors ${
              statusFilter === tab.id
                ? 'qb-btn-primary border-transparent'
                : 'qb-subpanel text-[#64748B] dark:text-[#94A3B8]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {editingDraft && (
        <div className="rounded-xl qb-luxury-panel p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
              Edit Draft (Requires Fresh Approval)
            </span>
            <button type="button" onClick={() => setEditingDraft(null)}>
              <X className="w-4 h-4 text-[#64748B]" />
            </button>
          </div>
          <input
            value={editingDraft.title}
            onChange={(e) => setEditingDraft({ ...editingDraft, title: e.target.value })}
            className="w-full px-3 py-2 rounded-lg qb-subpanel"
          />
          <textarea
            rows={4}
            value={editingDraft.content}
            onChange={(e) => setEditingDraft({ ...editingDraft, content: e.target.value })}
            className="w-full px-3 py-2 rounded-lg qb-subpanel font-mono"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <input
              value={editingDraft.sourceName}
              onChange={(e) => setEditingDraft({ ...editingDraft, sourceName: e.target.value })}
              placeholder="Source name"
              className="px-3 py-2 rounded-lg qb-subpanel"
            />
            <input
              value={editingDraft.sourceUrl}
              onChange={(e) => setEditingDraft({ ...editingDraft, sourceUrl: e.target.value })}
              placeholder="https://source-url..."
              className="px-3 py-2 rounded-lg qb-subpanel font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditingDraft(null)} className="px-3 py-1.5 rounded-lg qb-subpanel">
              Cancel
            </button>
            <button type="button" onClick={saveEditedDraft} className="px-3.5 py-1.5 rounded-lg qb-btn-primary">
              Save &amp; Re-Submit for Approval
            </button>
          </div>
        </div>
      )}

      {visibleRequests.length === 0 ? (
        <div className="rounded-xl qb-panel p-8 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
          <ShieldCheck className="w-7 h-7 mx-auto mb-2 opacity-60" />
          No items match the current approval filter.
        </div>
      ) : (
        <div className="space-y-3">
          {visibleRequests.map((req) => {
            const chosen = destSelection[req.id] ?? req.proposedDestinationIds;
            const isPending = req.status === 'PENDING_APPROVAL' || req.status === 'SAVED_LATER';
            return (
              <div key={req.id} className="rounded-xl qb-panel p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                        {req.headline}
                      </span>
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded ${
                          req.status === 'APPROVED'
                            ? 'qb-badge-bull'
                            : req.status === 'REJECTED'
                              ? 'qb-badge-bear'
                              : req.status === 'PENDING_APPROVAL'
                                ? 'qb-badge-warn'
                                : 'qb-badge-neutral'
                        }`}
                      >
                        {req.status}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded qb-subpanel text-[#64748B]">
                        {req.category}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                      Source: {req.sourceName || 'Internal'} · Detected: {formatTimestamp(req.createdAt)}
                      {req.draft?.verificationStatus ? ` · Verification: ${req.draft.verificationStatus}` : ''}
                    </div>
                  </div>
                  {req.sourceUrl && (
                    <a
                      href={req.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                    >
                      Source Link <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                {req.draft?.content && (
                  <div className="p-3 rounded-lg qb-subpanel text-xs whitespace-pre-wrap text-[#0F172A] dark:text-slate-200 max-h-40 overflow-y-auto">
                    {req.draft.content}
                  </div>
                )}

                {req.draft?.relevantAssets?.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {req.draft.relevantAssets.map((a) => (
                      <span key={a} className="text-[10px] font-mono px-2 py-0.5 rounded qb-subpanel">
                        {a}
                      </span>
                    ))}
                  </div>
                ) : null}

                {isPending && (
                  <>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="text-[#64748B] dark:text-[#94A3B8]">Destinations:</span>
                      {destinations.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => toggleDest(req.id, d.id, req.proposedDestinationIds)}
                          className={`px-2 py-0.5 rounded font-mono ${
                            chosen.includes(d.id) ? 'qb-badge-bull' : 'qb-subpanel text-[#64748B]'
                          }`}
                        >
                          {d.name}
                        </button>
                      ))}
                    </div>

                    {scheduleForId === req.id && (
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <input
                          type="datetime-local"
                          value={scheduleTime}
                          onChange={(e) => setScheduleTime(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg qb-subpanel"
                        />
                        <button
                          type="button"
                          disabled={!scheduleTime || busyId === req.id}
                          onClick={() => decide(req, 'approve_schedule')}
                          className="px-3 py-1.5 rounded-lg qb-btn-primary"
                        >
                          Confirm Schedule
                        </button>
                      </div>
                    )}

                    <input
                      value={decisionNotes[req.id] || ''}
                      onChange={(e) => setDecisionNotes({ ...decisionNotes, [req.id]: e.target.value })}
                      placeholder="Optional reviewer note (recorded in audit log)..."
                      className="w-full px-3 py-1.5 rounded-lg qb-subpanel text-xs"
                    />

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E2E8F0] dark:border-slate-400/[0.12]">
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => decide(req, 'approve_publish')}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium qb-btn-primary inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve &amp; Publish
                      </button>
                      <button
                        type="button"
                        onClick={() => setScheduleForId(scheduleForId === req.id ? null : req.id)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium qb-subpanel inline-flex items-center gap-1"
                      >
                        <CalendarClock className="w-3.5 h-3.5" />
                        Approve &amp; Schedule
                      </button>
                      {req.draft && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingDraft({
                              id: req.draft!.id,
                              title: req.draft!.title,
                              content: req.draft!.content,
                              category: req.draft!.category,
                              sourceName: req.draft!.sourceName,
                              sourceUrl: req.draft!.sourceUrl,
                            })
                          }
                          className="px-3 py-1.5 rounded-lg text-xs font-medium qb-subpanel"
                        >
                          Edit Draft
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => decide(req, 'save_later')}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium qb-subpanel"
                      >
                        Save for Later
                      </button>
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => decide(req, 'reject')}
                        className="ml-auto px-3 py-1.5 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  </>
                )}
                {req.decisionByEmail && (
                  <div className="text-[11px] font-mono text-[#64748B] dark:text-[#94A3B8]">
                    Decided by {req.decisionByEmail} {req.decidedAt ? `· ${formatTimestamp(req.decidedAt)}` : ''}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const ComposerSection: React.FC<{
  destinations: TelegramDestinationDto[];
  apiFetch: ApiCallFn;
  onRefresh: () => Promise<void>;
  notify: (type: 'ok' | 'err', text: string) => void;
}> = ({ destinations, apiFetch, onRefresh, notify }) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TelegramCategory>('product_update');
  const [parseMode, setParseMode] = useState<TelegramParseMode>('HTML');
  const [content, setContent] = useState('');
  const [selectedDestIds, setSelectedDestIds] = useState<number[]>([]);
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'none' | 'photo' | 'document'>('none');
  const [sourceName, setSourceName] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [buttons, setButtons] = useState<TelegramInlineButton[]>([]);
  const [scheduledLocal, setScheduledLocal] = useState('');
  const [repeatRule, setRepeatRule] = useState<'none' | 'daily' | 'weekly' | 'monthly'>('none');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const toggleDest = (id: number) =>
    setSelectedDestIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const saveDraft = async (submitForApproval: boolean) => {
    setBusy(true);
    try {
      const res = await apiFetch('/api/admin/telegram/drafts', {
        method: 'POST',
        body: JSON.stringify({
          title,
          category,
          parseMode,
          content,
          destinationIds: selectedDestIds,
          mediaUrl,
          mediaType,
          sourceName,
          sourceUrl,
          buttons: buttons.filter((b) => b.text && b.url),
          submitForApproval,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save draft');
      notify('ok', submitForApproval ? 'Submitted to Pending Approval queue.' : 'Draft saved.');
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  };

  const publishNow = async () => {
    setBusy(true);
    try {
      const res = await apiFetch('/api/admin/telegram/composer/publish', {
        method: 'POST',
        body: JSON.stringify({
          title,
          category,
          parseMode,
          content,
          destinationIds: selectedDestIds,
          mediaUrl,
          mediaType,
          sourceName,
          sourceUrl,
          buttons: buttons.filter((b) => b.text && b.url),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Publish failed');
      notify('ok', `Queued message for ${json.queuedCount} destination(s).`);
      setConfirmOpen(false);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Publish failed');
    } finally {
      setBusy(false);
    }
  };

  const scheduleMsg = async () => {
    if (!scheduledLocal) return;
    setBusy(true);
    try {
      const res = await apiFetch('/api/admin/telegram/scheduled', {
        method: 'POST',
        body: JSON.stringify({
          title,
          category,
          parseMode,
          content,
          destinationIds: selectedDestIds,
          mediaUrl,
          mediaType,
          buttons: buttons.filter((b) => b.text && b.url),
          scheduledAtUtc: new Date(scheduledLocal).toISOString(),
          displayTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          repeatRule,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Scheduling failed');
      notify('ok', 'Message scheduled.');
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Schedule failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
      <div className="xl:col-span-3 rounded-xl qb-panel p-5 space-y-4 text-xs">
        <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
          Manual Message Composer
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Headline / Title"
            className="md:col-span-2 px-3 py-2 rounded-lg qb-subpanel"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as TelegramCategory)}
            className="px-3 py-2 rounded-lg qb-subpanel"
          >
            {TELEGRAM_CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>{c.label}</option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <div className="text-[#475569] dark:text-[#94A3B8] font-medium">Select Destinations</div>
          <div className="flex flex-wrap gap-1.5">
            {destinations.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => toggleDest(d.id)}
                className={`px-2.5 py-1 rounded-md font-mono text-[11px] ${
                  selectedDestIds.includes(d.id) ? 'qb-badge-bull' : 'qb-subpanel text-[#64748B]'
                }`}
              >
                {d.name}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[#64748B]">Formatting:</span>
          {(['HTML', 'MarkdownV2', 'PLAIN'] as TelegramParseMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setParseMode(m)}
              className={`px-2.5 py-1 rounded font-mono text-[11px] ${
                parseMode === m ? 'qb-btn-primary' : 'qb-subpanel'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        <textarea
          rows={7}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Compose your Telegram message (supports <b>bold</b>, <i>italic</i>, <code>code</code>, links)..."
          className="w-full px-3 py-2.5 rounded-lg qb-subpanel font-mono text-xs text-[#0F172A] dark:text-[#F8FAFC]"
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          <select
            value={mediaType}
            onChange={(e) => setMediaType(e.target.value as 'none' | 'photo' | 'document')}
            className="px-3 py-2 rounded-lg qb-subpanel"
          >
            <option value="none">No Attachment</option>
            <option value="photo">Image URL (Photo)</option>
            <option value="document">Document URL (PDF/File)</option>
          </select>
          <input
            value={mediaUrl}
            onChange={(e) => setMediaUrl(e.target.value)}
            placeholder="https://... attachment URL"
            className="md:col-span-2 px-3 py-2 rounded-lg qb-subpanel font-mono"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          <input
            value={sourceName}
            onChange={(e) => setSourceName(e.target.value)}
            placeholder="Source attribution name (optional)"
            className="px-3 py-2 rounded-lg qb-subpanel"
          />
          <input
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder="https://source-url (optional)"
            className="px-3 py-2 rounded-lg qb-subpanel font-mono"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-medium text-[#475569] dark:text-[#94A3B8]">Inline URL Buttons</span>
            <button
              type="button"
              onClick={() => setButtons([...buttons, { text: '', url: '' }])}
              className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Add Button
            </button>
          </div>
          {buttons.map((b, idx) => (
            <div key={idx} className="grid grid-cols-5 gap-2">
              <input
                value={b.text}
                onChange={(e) => {
                  const next = [...buttons];
                  next[idx] = { ...next[idx], text: e.target.value };
                  setButtons(next);
                }}
                placeholder="Button label"
                className="col-span-2 px-2.5 py-1.5 rounded-lg qb-subpanel"
              />
              <input
                value={b.url}
                onChange={(e) => {
                  const next = [...buttons];
                  next[idx] = { ...next[idx], url: e.target.value };
                  setButtons(next);
                }}
                placeholder="https://..."
                className="col-span-2 px-2.5 py-1.5 rounded-lg qb-subpanel font-mono"
              />
              <button
                type="button"
                onClick={() => setButtons(buttons.filter((_, i) => i !== idx))}
                className="px-2 py-1.5 rounded-lg text-rose-500 qb-subpanel"
              >
                Remove
              </button>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-2 border-t border-[#E2E8F0] dark:border-slate-400/[0.12]">
          <input
            type="datetime-local"
            value={scheduledLocal}
            onChange={(e) => setScheduledLocal(e.target.value)}
            className="px-2.5 py-2 rounded-lg qb-subpanel"
          />
          <select
            value={repeatRule}
            onChange={(e) => setRepeatRule(e.target.value as 'none' | 'daily' | 'weekly' | 'monthly')}
            className="px-2.5 py-2 rounded-lg qb-subpanel"
          >
            <option value="none">One-time</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
          <button
            type="button"
            disabled={busy || !scheduledLocal}
            onClick={scheduleMsg}
            className="px-3 py-2 rounded-lg qb-subpanel font-medium inline-flex items-center justify-center gap-1"
          >
            <Clock className="w-3.5 h-3.5" /> Schedule
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={busy} onClick={() => saveDraft(false)} className="px-3.5 py-2 rounded-lg qb-subpanel">
            Save Draft
          </button>
          <button type="button" disabled={busy} onClick={() => saveDraft(true)} className="px-3.5 py-2 rounded-lg qb-badge-warn font-medium">
            Submit for Approval
          </button>
          <button
            type="button"
            disabled={busy || !content.trim() || selectedDestIds.length === 0}
            onClick={() => setConfirmOpen(true)}
            className="ml-auto px-4 py-2 rounded-lg qb-btn-primary font-medium inline-flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            Publish Immediately
          </button>
        </div>

        {confirmOpen && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-2">
            <div className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
              Confirm Immediate Broadcast
            </div>
            <p className="text-[11px] text-[#475569] dark:text-[#CBD5E1]">
              Send "{title || 'Manual Broadcast'}" to <strong>{selectedDestIds.length}</strong> Telegram destination(s) now? This action is recorded in the immutable publishing audit log.
            </p>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setConfirmOpen(false)} className="px-3 py-1.5 rounded-lg qb-subpanel">
                Cancel
              </button>
              <button type="button" disabled={busy} onClick={publishNow} className="px-3.5 py-1.5 rounded-lg qb-btn-primary">
                Confirm &amp; Send Now
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="xl:col-span-2 rounded-xl qb-luxury-panel p-5 space-y-3">
        <div className="text-xs font-mono uppercase text-[#64748B] dark:text-[#94A3B8]">
          Live Message Preview ({parseMode})
        </div>
        <div className="rounded-xl bg-[#0F172A] text-slate-100 p-4 text-xs whitespace-pre-wrap leading-relaxed min-h-[220px] border border-white/10">
          {title ? `** ${title} **\n\n` : ''}
          {content || 'Your formatted message preview will appear here...'}
          {sourceUrl ? `\n\n${sourceName ? `${sourceName}: ` : 'Source: '}${sourceUrl}` : ''}
        </div>
        {buttons.filter((b) => b.text && b.url).length > 0 && (
          <div className="space-y-1.5">
            {buttons.filter((b) => b.text && b.url).map((b, i) => (
              <div key={i} className="py-1.5 text-center rounded-lg bg-blue-500/15 text-blue-600 dark:text-blue-300 text-xs font-medium">
                {b.text}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const ScheduledSection: React.FC<{
  messages: TelegramScheduledMessageDto[];
  apiFetch: ApiCallFn;
  onRefresh: () => Promise<void>;
  notify: (type: 'ok' | 'err', text: string) => void;
}> = ({ messages, apiFetch, onRefresh, notify }) => {
  const act = async (id: number, action: 'pause' | 'resume' | 'cancel') => {
    try {
      const res = await apiFetch(`/api/admin/telegram/scheduled/${id}/status`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      if (!res.ok) throw new Error('Update failed');
      notify('ok', `Scheduled message ${action}d.`);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Action failed');
    }
  };

  return (
    <div className="rounded-xl qb-panel overflow-hidden">
      <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-slate-400/[0.12] flex items-center justify-between">
        <span className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
          Scheduled &amp; Recurring Publications ({messages.length})
        </span>
      </div>
      {messages.length === 0 ? (
        <div className="p-8 text-center text-xs text-[#64748B]">
          <CalendarClock className="w-6 h-6 mx-auto mb-2 opacity-60" />
          No scheduled messages yet. Use the Composer or Approve &amp; Schedule workflow.
        </div>
      ) : (
        <div className="divide-y divide-[#E2E8F0] dark:divide-slate-400/[0.08]">
          {messages.map((m) => (
            <div key={m.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{m.title}</span>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${m.status === 'SCHEDULED' ? 'qb-badge-bull' : m.status === 'PAUSED' ? 'qb-badge-warn' : 'qb-badge-neutral'}`}>
                    {m.status}
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded qb-subpanel">
                    {m.repeatRule}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-[#64748B]">
                  UTC: {formatTimestamp(m.scheduledAtUtc)} · TZ: {m.displayTimezone} · {m.destinationIds.length} dest(s)
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {m.status === 'SCHEDULED' && (
                  <button type="button" onClick={() => act(m.id, 'pause')} className="px-2.5 py-1 rounded qb-subpanel inline-flex items-center gap-1">
                    <Pause className="w-3 h-3" /> Pause
                  </button>
                )}
                {m.status === 'PAUSED' && (
                  <button type="button" onClick={() => act(m.id, 'resume')} className="px-2.5 py-1 rounded qb-badge-bull inline-flex items-center gap-1">
                    <Play className="w-3 h-3" /> Resume
                  </button>
                )}
                {m.status !== 'CANCELLED' && m.status !== 'SENT' && (
                  <button type="button" onClick={() => act(m.id, 'cancel')} className="px-2.5 py-1 rounded text-rose-600 dark:text-rose-400 hover:bg-rose-500/10">
                    Cancel
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const TemplatesSection: React.FC<{
  templates: TelegramTemplateDto[];
  apiFetch: ApiCallFn;
  onRefresh: () => Promise<void>;
  notify: (type: 'ok' | 'err', text: string) => void;
}> = ({ templates, apiFetch, onRefresh, notify }) => {
  const [selectedKey, setSelectedKey] = useState<string>(templates[0]?.templateKey || 'new_signal');
  const active = templates.find((t) => t.templateKey === selectedKey) || templates[0];
  const [body, setBody] = useState(active?.body || '');
  const [parseMode, setParseMode] = useState<TelegramParseMode>(active?.parseMode || 'HTML');
  const [saving, setSaving] = useState(false);

  const selectTemplate = (t: TelegramTemplateDto) => {
    setSelectedKey(t.templateKey);
    setBody(t.body);
    setParseMode(t.parseMode);
  };

  const save = async () => {
    if (!active) return;
    setSaving(true);
    try {
      const res = await apiFetch('/api/admin/telegram/templates', {
        method: 'POST',
        body: JSON.stringify({
          templateKey: active.templateKey,
          name: active.name,
          category: active.category,
          parseMode,
          body,
          requiredVars: active.requiredVars,
          enabled: active.enabled,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save template');
      notify('ok', `Saved "${active.name}" template.`);
      await onRefresh();
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Template save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <div className="rounded-xl qb-panel divide-y divide-[#E2E8F0] dark:divide-slate-400/[0.08] max-h-[540px] overflow-y-auto">
        {templates.map((t) => (
          <button
            key={t.templateKey}
            type="button"
            onClick={() => selectTemplate(t)}
            className={`w-full text-left px-4 py-3 text-xs transition-colors ${
              active?.templateKey === t.templateKey
                ? 'bg-blue-50 dark:bg-blue-500/15 border-l-2 border-blue-600'
                : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
            }`}
          >
            <div className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5"><FileText className="w-3.5 h-3.5 text-blue-500" />{t.name}</span>
              <span className="text-[10px] font-mono text-[#64748B]">v{t.version}</span>
            </div>
            <div className="text-[10px] font-mono text-[#64748B] mt-0.5">{t.templateKey} · {t.category}</div>
          </button>
        ))}
      </div>

      {active && (
        <div className="lg:col-span-2 rounded-xl qb-panel p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{active.name}</h4>
              <div className="text-[11px] font-mono text-[#64748B]">Required: {active.requiredVars.map((v) => `{{${v}}}`).join(', ') || 'None'}</div>
            </div>
            <select
              value={parseMode}
              onChange={(e) => setParseMode(e.target.value as TelegramParseMode)}
              className="px-2.5 py-1.5 rounded-lg qb-subpanel font-mono"
            >
              <option value="HTML">HTML</option>
              <option value="MarkdownV2">MarkdownV2</option>
              <option value="PLAIN">Plain Text</option>
            </select>
          </div>
          <textarea
            rows={10}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg qb-subpanel font-mono text-xs text-[#0F172A] dark:text-[#F8FAFC]"
          />
          <div className="flex flex-wrap gap-1.5">
            {TELEGRAM_TEMPLATE_VARIABLES.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setBody((prev) => `${prev}{{${v}}}`)}
                className="px-2 py-0.5 rounded qb-subpanel font-mono text-[10px] hover:bg-blue-500/10"
              >
                {`{{${v}}}`}
              </button>
            ))}
          </div>
          <div className="flex justify-end">
            <button type="button" disabled={saving} onClick={save} className="px-4 py-2 rounded-lg qb-btn-primary font-medium">
              {saving ? 'Saving...' : 'Save Template Version'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
