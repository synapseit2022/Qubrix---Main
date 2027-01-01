import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CalendarClock,
  CheckCircle2,
  Mail,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import type { ErpAiAgentDTO } from '../../types/enterprise.ts';
import { erpRequest, fmtUsd } from '../enterprise/erpApi.ts';

interface ConversationRow {
  id: number;
  companyId: number;
  agentId: number;
  agentName: string | null;
  agentCode: string | null;
  roleTitle: string | null;
  primaryModel: string | null;
  title: string;
  createdByEmail: string;
  lastMessageAt: string;
  createdAt: string;
}

interface MessageRow {
  id: number;
  conversationId: number;
  senderType: string;
  senderEmail: string;
  content: string;
  approvalQueueId: number | null;
  attachmentsJson?: Array<{ name: string; mimeType: string; sizeBytes: number }>;
  metadataJson?: {
    riskLevel?: string;
    estimatedTokens?: number;
    estimatedCostUsd?: number;
    status?: string;
    decision?: string;
  };
  createdAt: string;
}

export interface AiEmployeeChatPanelProps {
  companyId: number;
  agents: ErpAiAgentDTO[];
  isAdmin: boolean;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
  onJumpToApprovals: () => void;
  onDataChanged: () => void;
}

const CARD = 'rounded-xl qb-panel p-4 sm:p-5';
const INPUT =
  'w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100';
const BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white transition disabled:opacity-50';
const BTN_SEC =
  'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition disabled:opacity-50';

export const AiEmployeeChatPanel: React.FC<AiEmployeeChatPanelProps> = ({
  companyId,
  agents,
  isAdmin,
  onNotify,
  onJumpToApprovals,
  onDataChanged,
}) => {
  const { getToken, user } = useAuth();
  const [selectedAgentId, setSelectedAgentId] = useState<string>('');
  const [conversations, setConversations] = useState<ConversationRow[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);

  const [draft, setDraft] = useState('');
  const [deadline, setDeadline] = useState('');
  const [attachments, setAttachments] = useState<Array<{ name: string; mimeType: string; sizeBytes: number }>>([]);
  const [offlineTargetId, setOfflineTargetId] = useState<number | null>(null);
  const [offlineEmail, setOfflineEmail] = useState('');
  const [offlineLevel, setOfflineLevel] = useState(1);
  const [sendingEmail, setSendingEmail] = useState(false);

  useEffect(() => {
    if (user?.email && !offlineEmail) setOfflineEmail(user.email);
  }, [user?.email, offlineEmail]);

  useEffect(() => {
    if (agents.length > 0 && !agents.some((a) => String(a.id) === selectedAgentId)) {
      setSelectedAgentId(String(agents[0].id));
    }
  }, [agents, selectedAgentId]);

  const loadConversations = useCallback(async () => {
    setLoadingList(true);
    try {
      const qs = selectedAgentId ? `?agentId=${selectedAgentId}` : '';
      const res = await erpRequest<{ conversations: ConversationRow[] }>(
        getToken,
        companyId,
        `/ai/conversations${qs}`
      );
      setConversations(res.conversations || []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load conversations', 'err');
    } finally {
      setLoadingList(false);
    }
  }, [getToken, companyId, selectedAgentId, onNotify]);

  const loadMessages = useCallback(
    async (convId: number) => {
      setLoadingMsgs(true);
      try {
        const res = await erpRequest<{ conversation: ConversationRow; messages: MessageRow[] }>(
          getToken,
          companyId,
          `/ai/conversations/${convId}`
        );
        setMessages(res.messages || []);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Failed to load thread', 'err');
      } finally {
        setLoadingMsgs(false);
      }
    },
    [getToken, companyId, onNotify]
  );

  useEffect(() => {
    setActiveConvId(null);
    setMessages([]);
    loadConversations();
  }, [companyId, selectedAgentId, loadConversations]);

  useEffect(() => {
    if (activeConvId) loadMessages(activeConvId);
  }, [activeConvId, loadMessages]);

  const handleFileMeta = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 5 - attachments.length);
    if (files.length === 0) return;
    setAttachments((prev) => [
      ...prev,
      ...files.map((f) => ({
        name: f.name,
        mimeType: f.type || 'application/octet-stream',
        sizeBytes: f.size,
      })),
    ]);
    e.target.value = '';
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || !selectedAgentId) return;
    setSending(true);
    try {
      const res = await erpRequest<{
        conversationId: number;
        userMessage: MessageRow;
        aiMessage: MessageRow;
        approvalItem: { id: number; status: string };
      }>(getToken, companyId, '/ai/conversations/send', {
        method: 'POST',
        body: JSON.stringify({
          agentId: Number(selectedAgentId),
          conversationId: activeConvId,
          content: draft.trim(),
          attachments,
          requestedDeadline: deadline || undefined,
        }),
      });
      setDraft('');
      setAttachments([]);
      setDeadline('');
      setActiveConvId(res.conversationId);
      setMessages((prev) =>
        activeConvId === res.conversationId ? [...prev, res.userMessage, res.aiMessage] : [res.userMessage, res.aiMessage]
      );
      onNotify(
        res.approvalItem.status === 'pending'
          ? `Execution plan #${res.approvalItem.id} queued for human approval.`
          : `Low-risk task plan #${res.approvalItem.id} completed.`
      );
      loadConversations();
      onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to send task message', 'err');
    } finally {
      setSending(false);
    }
  };

  const handleSendOfflineEmail = async (approvalId: number) => {
    if (!offlineEmail.includes('@')) {
      onNotify('Enter a valid recipient email address.', 'err');
      return;
    }
    setSendingEmail(true);
    try {
      const res = await erpRequest<{ ok: boolean; error?: string; expiresAt?: string }>(
        getToken,
        companyId,
        `/ai/approvals/${approvalId}/notify-offline`,
        {
          method: 'POST',
          body: JSON.stringify({ recipientEmail: offlineEmail.trim(), escalationLevel: offlineLevel }),
        }
      );
      if (res.ok) {
        onNotify(`Offline approval email sent to ${offlineEmail.trim()}.`);
        setOfflineTargetId(null);
      } else {
        onNotify(res.error || 'Could not send email (verify SMTP configuration).', 'err');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Email notification failed', 'err');
    } finally {
      setSendingEmail(false);
    }
  };

  const activeAgent = agents.find((a) => String(a.id) === selectedAgentId);

  return (
    <div className="grid lg:grid-cols-12 gap-4">
      {/* Left Sidebar: Agent selector & threads */}
      <div className={`${CARD} lg:col-span-4 space-y-3`}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-slate-50">
            <MessageSquare className="w-4 h-4 text-cyan-500" /> AI Threads
          </h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setActiveConvId(null);
                setMessages([]);
              }}
              className={BTN}
              title="Start new conversation"
            >
              <Plus className="w-3.5 h-3.5" /> New
            </button>
            <button type="button" onClick={loadConversations} className={BTN_SEC} title="Refresh threads">
              <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
            AI Employee
          </label>
          <select
            className={INPUT}
            value={selectedAgentId}
            onChange={(e) => setSelectedAgentId(e.target.value)}
          >
            {agents.length === 0 && <option value="">No AI employees in company</option>}
            {agents.map((ag) => (
              <option key={ag.id} value={ag.id}>
                {ag.code} — {ag.name} ({ag.status})
              </option>
            ))}
          </select>
        </div>

        {activeAgent && (
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-2.5 text-[11px] space-y-1 bg-slate-50/60 dark:bg-white/[0.02]">
            <div className="font-semibold text-slate-800 dark:text-slate-100">{activeAgent.roleTitle}</div>
            <div className="flex items-center justify-between text-slate-500">
              <span>{activeAgent.requiresHumanApproval ? 'Approval Required' : 'Low-risk Direct'}</span>
              <span className="font-mono text-[10px]">
                {(activeAgent as unknown as { primaryModel?: string }).primaryModel || 'default'}
              </span>
            </div>
          </div>
        )}

        <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-0.5">
          {!loadingList && conversations.length === 0 && (
            <p className="text-xs text-slate-500 py-6 text-center">
              No conversations yet. Send a task below to generate an execution plan.
            </p>
          )}
          {conversations.map((c) => {
            const active = activeConvId === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveConvId(c.id)}
                className={`w-full text-left rounded-lg p-2.5 border transition text-xs ${
                  active
                    ? 'border-cyan-500 bg-cyan-500/10'
                    : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                }`}
              >
                <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{c.title}</div>
                <div className="flex items-center justify-between text-[10.5px] text-slate-500 mt-0.5">
                  <span>{c.agentCode || 'AI'}</span>
                  <span className="tabular-nums">{new Date(c.lastMessageAt).toLocaleDateString()}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Main Panel: Messages & Composer */}
      <div className={`${CARD} lg:col-span-8 flex flex-col justify-between gap-3 min-h-[520px]`}>
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/[0.07] pb-2.5">
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-slate-50">
              {activeConvId ? `Conversation #${activeConvId}` : 'New AI Task Conversation'}
            </div>
            <div className="text-[11px] text-slate-500">
              Protected actions pause automatically with an approval card before executing.
            </div>
          </div>
          <button type="button" onClick={onJumpToApprovals} className={BTN_SEC}>
            <ShieldCheck className="w-3.5 h-3.5 text-cyan-500" /> Open Queue
          </button>
        </div>

        <div className="flex-1 space-y-3 max-h-[380px] overflow-y-auto pr-1">
          {loadingMsgs && <p className="text-xs text-slate-500 py-8 text-center">Loading messages…</p>}
          {!loadingMsgs && messages.length === 0 && (
            <div className="py-12 text-center space-y-1.5 text-xs text-slate-500">
              <Bot className="w-7 h-7 mx-auto text-cyan-500/70" />
              <p className="font-medium text-slate-700 dark:text-slate-300">
                Assign a task or ask {activeAgent?.name || 'your AI employee'} for a plan
              </p>
              <p className="text-[11px]">
                Every message calculates risk, estimated tokens/cost, and requires human approval before protected actions.
              </p>
            </div>
          )}

          {messages.map((m) => {
            const isUser = m.senderType === 'user';
            const isSystem = m.senderType === 'system';
            const isApprovalCard = m.senderType === 'approval_card';
            const risk = m.metadataJson?.riskLevel;

            if (isSystem) {
              return (
                <div
                  key={m.id}
                  className="text-[11px] text-center px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-white/[0.05] text-slate-600 dark:text-slate-300"
                >
                  {m.content}
                </div>
              );
            }

            return (
              <div key={m.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs space-y-2 border ${
                    isUser
                      ? 'bg-cyan-600 text-white border-cyan-500'
                      : isApprovalCard
                      ? 'bg-amber-50/70 dark:bg-amber-500/[0.07] border-amber-300/70 dark:border-amber-500/30 text-slate-800 dark:text-slate-100'
                      : 'bg-slate-50 dark:bg-white/[0.04] border-slate-200 dark:border-white/[0.08] text-slate-800 dark:text-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 text-[10.5px] opacity-80">
                    <span className="inline-flex items-center gap-1 font-semibold">
                      {isUser ? <User className="w-3 h-3" /> : <Bot className="w-3 h-3" />}
                      {isUser ? m.senderEmail : isApprovalCard ? 'Execution Plan · Approval Card' : m.senderEmail}
                    </span>
                    <span className="tabular-nums">{new Date(m.createdAt).toLocaleTimeString()}</span>
                  </div>

                  <pre className="whitespace-pre-wrap font-sans leading-relaxed text-xs">{m.content}</pre>

                  {Array.isArray(m.attachmentsJson) && m.attachmentsJson.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {m.attachmentsJson.map((att, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-black/10 dark:bg-white/10"
                        >
                          <Paperclip className="w-2.5 h-2.5" /> {att.name}
                        </span>
                      ))}
                    </div>
                  )}

                  {isApprovalCard && m.approvalQueueId && (
                    <div className="pt-2 border-t border-amber-300/50 dark:border-amber-500/20 space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-[10.5px]">
                        {risk && (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-bold uppercase ${
                              risk === 'high'
                                ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                                : risk === 'medium'
                                ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                                : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {risk === 'high' ? <AlertTriangle className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                            {risk} risk
                          </span>
                        )}
                        {typeof m.metadataJson?.estimatedTokens === 'number' && (
                          <span className="tabular-nums text-slate-600 dark:text-slate-300">
                            ~{m.metadataJson.estimatedTokens.toLocaleString()} tok
                          </span>
                        )}
                        {typeof m.metadataJson?.estimatedCostUsd === 'number' && (
                          <span className="tabular-nums text-slate-600 dark:text-slate-300">
                            Est. {fmtUsd(m.metadataJson.estimatedCostUsd)}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={onJumpToApprovals} className={BTN}>
                          <ShieldCheck className="w-3 h-3" /> Review #{m.approvalQueueId}
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() =>
                              setOfflineTargetId((cur) => (cur === m.approvalQueueId ? null : m.approvalQueueId))
                            }
                            className={BTN_SEC}
                          >
                            <Mail className="w-3 h-3" /> Send Offline Approval Email
                          </button>
                        )}
                      </div>

                      {offlineTargetId === m.approvalQueueId && isAdmin && (
                        <div className="flex flex-wrap items-center gap-2 pt-1.5">
                          <input
                            className="flex-1 min-w-[170px] px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.15]"
                            type="email"
                            placeholder="Approver email"
                            value={offlineEmail}
                            onChange={(e) => setOfflineEmail(e.target.value)}
                          />
                          <select
                            className="px-2 py-1.5 text-xs rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.15]"
                            value={offlineLevel}
                            onChange={(e) => setOfflineLevel(Number(e.target.value))}
                          >
                            <option value={1}>Level 1</option>
                            <option value={2}>Level 2</option>
                            <option value={3}>Level 3</option>
                          </select>
                          <button
                            type="button"
                            disabled={sendingEmail}
                            onClick={() => handleSendOfflineEmail(m.approvalQueueId!)}
                            className={BTN}
                          >
                            {sendingEmail ? 'Sending…' : 'Send Email'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Composer */}
        <form onSubmit={handleSend} className="space-y-2 border-t border-slate-200 dark:border-white/[0.07] pt-3">
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {attachments.map((att, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1 text-[10.5px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.07] text-slate-700 dark:text-slate-200"
                >
                  <Paperclip className="w-3 h-3" /> {att.name}
                  <button
                    type="button"
                    onClick={() => setAttachments((p) => p.filter((_, i) => i !== idx))}
                    className="hover:text-rose-500"
                    aria-label="Remove attachment"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <textarea
            rows={2}
            className={INPUT}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Describe the task, goal, or question for this AI employee..."
            disabled={agents.length === 0 || sending}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className={`${BTN_SEC} cursor-pointer`}>
                <Paperclip className="w-3.5 h-3.5" /> Attach Info
                <input type="file" multiple className="hidden" onChange={handleFileMeta} />
              </label>
              <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                <CalendarClock className="w-3.5 h-3.5" />
                <input
                  type="date"
                  className="px-2 py-1 text-[11px] rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-700 dark:text-slate-200"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  aria-label="Requested deadline"
                />
              </div>
            </div>
            <button type="submit" disabled={!draft.trim() || !selectedAgentId || sending} className={BTN}>
              <Send className="w-3.5 h-3.5" /> {sending ? 'Submitting…' : 'Send & Generate Plan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
