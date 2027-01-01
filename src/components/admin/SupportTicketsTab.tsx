import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Inbox,
  Lock,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import { formatTimestamp } from '../../utils/format.ts';
import type {
  SupportTicketDto,
  TicketPriority,
  TicketStatus,
} from '../../types/management.ts';

const CANNED_REPLIES = [
  'Thank you for reaching out! We have reviewed your account and confirmed your tier permissions are active.',
  'We verified your payment transaction on our ledger and refreshed your subscription expiry date.',
  'Could you please share a screenshot or timestamp of the issue so our technical team can reproduce it quickly?',
];

export const SupportTicketsTab: React.FC = () => {
  const { getToken } = useAuth();
  const [tickets, setTickets] = useState<SupportTicketDto[]>([]);
  const [agents, setAgents] = useState<Array<{ id: number; email: string; displayName: string | null; role: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | TicketStatus>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState('');
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/staff/tickets', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load tickets');
      const list = (json.tickets || []) as SupportTicketDto[];
      setTickets(list);
      setAgents(json.agents || []);
      setSelectedId((prev) => (prev && list.some((t) => t.id === prev) ? prev : list[0]?.id ?? null));
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to load support queue.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.ticketNumber.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.userEmail.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [tickets, statusFilter, query]);

  const selected = useMemo(
    () => tickets.find((t) => t.id === selectedId) || null,
    [tickets, selectedId]
  );

  const handleUpdateMeta = async (patch: {
    status?: TicketStatus;
    priority?: TicketPriority;
    assignedAgentUserId?: number | null;
  }) => {
    if (!selected) return;
    setBusy(true);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/staff/tickets/${selected.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Update failed');
      setTickets((prev) => prev.map((t) => (t.id === selected.id ? json.ticket : t)));
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to update ticket.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !replyText.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/staff/tickets/${selected.id}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: replyText.trim(), isInternalNote }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to send reply');
      setTickets((prev) => prev.map((t) => (t.id === selected.id ? json.ticket : t)));
      setReplyText('');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="p-5 sm:p-6 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <Inbox className="w-4 h-4 text-sky-500 dark:text-sky-400" />
            Support Ticket &amp; Helpdesk Queue ({tickets.length})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Assign tickets to Support or Admin staff, track response SLAs, add private agent notes, and resolve member requests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ticket #, email, subject..."
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | TicketStatus)}
            className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
          >
            <option value="all">All Statuses</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="waiting_user">Waiting on Member</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>
          <button
            type="button"
            onClick={loadTickets}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </section>

      {feedback && (
        <div className="px-4 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-200">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Ticket Queue List */}
        <section className="lg:col-span-5 rounded-xl qb-panel overflow-hidden flex flex-col max-h-[620px]">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#080C14] flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Queue ({filtered.length})</span>
            <span className="font-mono tabular-nums">
              Open: {tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length}
            </span>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-white/[0.06] overflow-y-auto flex-1">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No tickets match the current filter. Members can open new tickets from Help &amp; Support.
              </div>
            ) : (
              filtered.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`w-full text-left p-4 transition-colors space-y-1.5 ${
                    selectedId === t.id
                      ? 'bg-sky-500/10'
                      : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="font-semibold text-sky-600 dark:text-sky-300">
                      {t.ticketNumber}
                    </span>
                    <span
                      className={`uppercase font-semibold ${
                        t.status === 'resolved' || t.status === 'closed'
                          ? 'text-emerald-600 dark:text-emerald-300'
                          : t.priority === 'urgent' || t.priority === 'high'
                          ? 'text-rose-600 dark:text-rose-300'
                          : 'text-amber-600 dark:text-amber-300'
                      }`}
                    >
                      {t.status.replace('_', ' ')} · {t.priority}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {t.subject}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="truncate">{t.userEmail}</span>
                    <span className="font-mono shrink-0">{t.category}</span>
                  </div>
                </button>
              ))
            )}
          </div>
        </section>

        {/* Ticket Thread & Controls */}
        <section className="lg:col-span-7 rounded-xl qb-panel p-5 flex flex-col max-h-[620px]">
          {!selected ? (
            <div className="flex-1 flex flex-col items-center justify-center text-xs text-slate-500 py-16">
              Select a support ticket on the left to inspect conversation history, assign an agent, or send a reply.
            </div>
          ) : (
            <div className="flex flex-col h-full gap-4 overflow-hidden">
              <div className="border-b border-slate-200 dark:border-white/[0.08] pb-3 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {selected.ticketNumber} · {selected.category.toUpperCase()} · Opened{' '}
                      {formatTimestamp(selected.createdAt)}
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-50 mt-0.5">
                      {selected.subject}
                    </h4>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Member: <span className="font-mono text-slate-700 dark:text-slate-200">{selected.userEmail}</span>
                      {selected.responseMinutes !== null && (
                        <span> · 1st Response: {selected.responseMinutes}m</span>
                      )}
                    </div>
                  </div>
                  {selected.status !== 'resolved' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleUpdateMeta({ status: 'resolved' })}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Mark Resolved
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={selected.status}
                    disabled={busy}
                    onChange={(e) => handleUpdateMeta({ status: e.target.value as TicketStatus })}
                    className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    <option value="open">Status: Open</option>
                    <option value="in_progress">Status: In Progress</option>
                    <option value="waiting_user">Status: Waiting User</option>
                    <option value="resolved">Status: Resolved</option>
                    <option value="closed">Status: Closed</option>
                  </select>

                  <select
                    value={selected.priority}
                    disabled={busy}
                    onChange={(e) => handleUpdateMeta({ priority: e.target.value as TicketPriority })}
                    className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    <option value="low">Priority: Low</option>
                    <option value="normal">Priority: Normal</option>
                    <option value="high">Priority: High</option>
                    <option value="urgent">Priority: Urgent</option>
                  </select>

                  <select
                    value={selected.assignedAgentUserId ?? ''}
                    disabled={busy}
                    onChange={(e) =>
                      handleUpdateMeta({
                        assignedAgentUserId: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Unassigned Agent</option>
                    {agents.map((ag) => (
                      <option key={ag.id} value={ag.id}>
                        Agent: {ag.displayName || ag.email.split('@')[0]} ({ag.role})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Conversation Thread */}
              <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                {selected.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3 rounded-lg border text-xs space-y-1 ${
                      m.isInternalNote
                        ? 'bg-amber-500/10 border-amber-500/30'
                        : m.authorRole === 'member'
                        ? 'bg-slate-50 dark:bg-[#080C14] border-slate-200 dark:border-white/[0.08]'
                        : 'bg-sky-500/10 border-sky-500/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        {m.isInternalNote && <Lock className="w-3 h-3 text-amber-500" />}
                        {m.authorEmail}
                        <span className="text-slate-400">
                          · {m.isInternalNote ? 'INTERNAL STAFF NOTE' : m.authorRole.toUpperCase()}
                        </span>
                      </span>
                      <span className="text-slate-400">{formatTimestamp(m.createdAt)}</span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {m.message}
                    </p>
                  </div>
                ))}
              </div>

              {/* Reply Composer */}
              <form onSubmit={handleSendReply} className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/[0.08]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {CANNED_REPLIES.map((snippet, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setReplyText(snippet)}
                        className="px-2 py-1 rounded border border-slate-200 dark:border-white/[0.1] text-[10px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                      >
                        Canned #{idx + 1}
                      </button>
                    ))}
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isInternalNote}
                      onChange={(e) => setIsInternalNote(e.target.checked)}
                      className="rounded border-slate-400"
                    />
                    <MessageSquare className="w-3 h-3 text-amber-500" />
                    Private Internal Note
                  </label>
                </div>

                <div className="flex gap-2">
                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={
                      isInternalNote
                        ? 'Write private internal staff note (hidden from member)...'
                        : 'Reply to member ticket...'
                    }
                    className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 resize-none"
                  />
                  <button
                    type="submit"
                    disabled={busy || !replyText.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400 disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {isInternalNote ? 'Save Note' : 'Send Reply'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
