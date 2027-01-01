import React, { useCallback, useEffect, useState } from 'react';
import {
  Bug,
  Download,
  Eye,
  FileText,
  HelpCircle,
  LifeBuoy,
  Megaphone,
  Plus,
  Receipt,
  RefreshCw,
  Send,
  ThumbsUp,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import type { AuthorizedSignatoryDto, LetterheadPadDto } from '../types/documents.ts';
import { exportBillingInvoiceDocx } from '../utils/docxBuilder.ts';
import { downloadBillingInvoicePdf } from '../utils/invoicePdf.ts';
import { InvoicePreviewModal } from './LetterheadPreviewSheet.tsx';
import { formatTimestamp } from '../utils/format.ts';
import type {
  AnnouncementDto,
  BillingLedgerRecordDto,
  CmsDocumentDto,
  FeedbackItemDto,
  SupportTicketDto,
  TicketCategory,
  TicketPriority,
} from '../types/management.ts';

export type PortalTab = 'tickets' | 'invoices' | 'changelog' | 'feedback' | 'legal';

export interface MemberPortalViewProps {
  activeSubTab?: PortalTab;
  hideSubNav?: boolean;
}

export const MemberPortalView: React.FC<MemberPortalViewProps> = ({
  activeSubTab,
  hideSubNav = false,
}) => {
  const { getToken } = useAuth();
  const [internalTab, setInternalTab] = useState<PortalTab>('tickets');
  const tab = activeSubTab ?? internalTab;
  const setTab = setInternalTab;
  const [tickets, setTickets] = useState<SupportTicketDto[]>([]);
  const [invoices, setInvoices] = useState<BillingLedgerRecordDto[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementDto[]>([]);
  const [feedbackItems, setFeedbackItems] = useState<FeedbackItemDto[]>([]);
  const [cmsDocs, setCmsDocs] = useState<CmsDocumentDto[]>([]);
  const [selectedDocSlug, setSelectedDocSlug] = useState<CmsDocumentDto['slug']>('faq');
  const [activeLetterhead, setActiveLetterhead] = useState<LetterheadPadDto | null>(null);
  const [defaultSignatory, setDefaultSignatory] = useState<AuthorizedSignatoryDto | null>(null);
  const [previewInvoice, setPreviewInvoice] = useState<BillingLedgerRecordDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Ticket creation form
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<TicketCategory>('general');
  const [priority, setPriority] = useState<TicketPriority>('normal');
  const [message, setMessage] = useState('');
  const [activeTicketId, setActiveTicketId] = useState<number | null>(null);
  const [replyInput, setReplyInput] = useState('');

  // Feedback form
  const [fbKind, setFbKind] = useState<'bug' | 'feature'>('feature');
  const [fbSeverity, setFbSeverity] = useState<FeedbackItemDto['severity']>('medium');
  const [fbTitle, setFbTitle] = useState('');
  const [fbDescription, setFbDescription] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const headers = { Authorization: `Bearer ${token}` };
      const [tRes, iRes, aRes, fRes, cRes, lhRes] = await Promise.all([
        siteFetch('/api/member/tickets', { headers }),
        siteFetch('/api/member/invoices', { headers }),
        siteFetch('/api/member/announcements', { headers }),
        siteFetch('/api/member/feedback', { headers }),
        siteFetch('/api/member/cms', { headers }),
        siteFetch('/api/documents/default-letterhead', { headers }),
      ]);
      const [tJson, iJson, aJson, fJson, cJson] = await Promise.all([
        tRes.json(),
        iRes.json(),
        aRes.json(),
        fRes.json(),
        cRes.json(),
      ]);
      const loadedTickets = (tJson.tickets || []) as SupportTicketDto[];
      setTickets(loadedTickets);
      setActiveTicketId((prev) =>
        prev && loadedTickets.some((t) => t.id === prev) ? prev : loadedTickets[0]?.id ?? null
      );
      setInvoices(iJson.invoices || []);
      setAnnouncements(aJson.announcements || []);
      setFeedbackItems(fJson.items || []);
      setCmsDocs(cJson.documents || []);
      if (lhRes.ok) {
        const lhJson = await lhRes.json();
        setActiveLetterhead((lhJson.letterhead || null) as LetterheadPadDto | null);
        setDefaultSignatory((lhJson.signatory || null) as AuthorizedSignatoryDto | null);
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to load Help & Support data.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/member/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ subject, category, priority, message }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to submit ticket');
      setSubject('');
      setMessage('');
      setActiveTicketId(json.ticket.id);
      setNotice(`Ticket ${json.ticket.ticketNumber} submitted.`);
      await loadAll();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Ticket submission failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleReplyTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicketId || !replyInput.trim()) return;
    setBusy(true);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/member/tickets/${activeTicketId}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: replyInput }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Reply failed');
      setReplyInput('');
      setTickets((prev) => prev.map((t) => (t.id === activeTicketId ? json.ticket : t)));
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to reply.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbTitle.trim() || !fbDescription.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const token = await getToken();
      const envInfo = `${window.innerWidth}x${window.innerHeight} · ${navigator.platform || 'Web'}`;
      const res = await siteFetch('/api/member/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          kind: fbKind,
          severity: fbSeverity,
          title: fbTitle,
          description: fbDescription,
          environmentInfo: envInfo,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Submission failed');
      setFbTitle('');
      setFbDescription('');
      setNotice('Submitted to Feedback & Bug Triage Board.');
      await loadAll();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to submit feedback.');
    } finally {
      setBusy(false);
    }
  };

  const handleVote = async (id: number) => {
    try {
      const token = await getToken();
      await siteFetch(`/api/member/feedback/${id}/vote`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      await loadAll();
    } catch {
      // Ignore vote error silently
    }
  };

  const activeTicket = tickets.find((t) => t.id === activeTicketId) || null;
  const activeDoc = cmsDocs.find((d) => d.slug === selectedDocSlug) || cmsDocs[0] || null;

  return (
    <div className="space-y-6">
      {/* Header & Navigation Tabs */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <LifeBuoy className="w-5 h-5 text-sky-500 dark:text-sky-400" />
              Help, Support, Billing &amp; Feedback Center
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Open support tickets, download PDF subscription receipts, track product updates, vote on features, and inspect legal &amp; FAQ docs.
            </p>
          </div>
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {!hideSubNav && (
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
            {(
              [
                { id: 'tickets', label: `Support Tickets (${tickets.length})`, icon: HelpCircle },
                { id: 'invoices', label: `Invoices (${invoices.length})`, icon: Receipt },
                { id: 'changelog', label: `Announcements (${announcements.length})`, icon: Megaphone },
                { id: 'feedback', label: `Bugs & Feedback (${feedbackItems.length})`, icon: Bug },
                { id: 'legal', label: 'Legal & FAQ', icon: FileText },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    tab === t.id
                      ? 'bg-white dark:bg-[#141E30] text-sky-600 dark:text-sky-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {notice && (
        <div className="px-4 py-2.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-xs text-sky-700 dark:text-sky-200">
          {notice}
        </div>
      )}

      {/* TAB 1: Support Tickets */}
      {tab === 'tickets' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 p-5 rounded-xl qb-panel space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Submit New Support Request
            </h3>
            <form onSubmit={handleCreateTicket} className="space-y-2.5 text-xs">
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject (e.g. USDC payment verification or plan question)"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as TicketCategory)}
                  className="px-2.5 py-2 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                >
                  <option value="billing">Billing &amp; Invoices</option>
                  <option value="account">Account &amp; Access</option>
                  <option value="bug">Technical Bug</option>
                  <option value="feature">Feature Inquiry</option>
                  <option value="general">General Help</option>
                </select>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TicketPriority)}
                  className="px-2.5 py-2 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                >
                  <option value="low">Low Priority</option>
                  <option value="normal">Normal Priority</option>
                  <option value="high">High Priority</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
              <textarea
                rows={3}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Describe what you need help with..."
                className="w-full px-3 py-2 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 resize-none"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 text-slate-950 font-semibold hover:bg-sky-400"
              >
                <Plus className="w-3.5 h-3.5" />
                Submit Ticket
              </button>
            </form>

            <div className="pt-3 border-t border-slate-200 dark:border-white/[0.08] space-y-2 max-h-72 overflow-y-auto">
              {tickets.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">No tickets submitted yet.</p>
              ) : (
                tickets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTicketId(t.id)}
                    className={`w-full text-left p-3 rounded-lg border text-xs transition-colors ${
                      activeTicketId === t.id
                        ? 'border-sky-500/40 bg-sky-500/10'
                        : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="text-sky-600 dark:text-sky-300 font-semibold">{t.ticketNumber}</span>
                      <span className="uppercase">{t.status.replace('_', ' ')}</span>
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                      {t.subject}
                    </div>
                  </button>
                ))
              )}
            </div>
          </section>

          <section className="lg:col-span-7 p-5 rounded-xl qb-panel flex flex-col justify-between min-h-[420px]">
            {!activeTicket ? (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
                Select or open a ticket to communicate with Support staff.
              </div>
            ) : (
              <div className="flex flex-col h-full gap-3">
                <div className="border-b border-slate-200 dark:border-white/[0.08] pb-3">
                  <div className="text-[11px] font-mono text-slate-500">
                    {activeTicket.ticketNumber} · {activeTicket.category.toUpperCase()} ·{' '}
                    {activeTicket.status.replace('_', ' ').toUpperCase()}
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    {activeTicket.subject}
                  </h4>
                </div>
                <div className="flex-1 overflow-y-auto space-y-2.5 max-h-72 pr-1">
                  {activeTicket.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`p-3 rounded-lg border text-xs ${
                        m.authorRole === 'member'
                          ? 'bg-slate-50 dark:bg-[#080C14] border-slate-200 dark:border-white/[0.08]'
                          : 'bg-sky-500/10 border-sky-500/25'
                      }`}
                    >
                      <div className="flex justify-between font-mono text-[10px] text-slate-500 mb-1">
                        <span>{m.authorRole === 'member' ? 'You' : `${m.authorEmail} (Support)`}</span>
                        <span>{formatTimestamp(m.createdAt)}</span>
                      </div>
                      <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap">{m.message}</p>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleReplyTicket} className="flex gap-2 pt-2 border-t border-slate-200 dark:border-white/[0.08]">
                  <input
                    type="text"
                    value={replyInput}
                    onChange={(e) => setReplyInput(e.target.value)}
                    placeholder="Add a reply..."
                    className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={busy || !replyInput.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Reply
                  </button>
                </form>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Member Billing Invoices */}
      {tab === 'invoices' && (
        <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Your Subscription Invoices &amp; Digital Receipts
          </h3>
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500">
                  <th className="py-2.5 px-3">Invoice</th>
                  <th className="py-2.5 px-3">Plan &amp; Method</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3 text-right">PDF Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
                {invoices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500 font-sans">
                      No subscription payments recorded on your account yet.
                    </td>
                  </tr>
                ) : (
                  invoices.map((inv) => (
                    <tr key={inv.id} className="even:bg-slate-50/50 dark:even:bg-white/[0.02]">
                      <td className="py-2.5 px-3 font-semibold text-sky-600 dark:text-sky-300">
                        {inv.invoiceNumber}
                      </td>
                      <td className="py-2.5 px-3 uppercase">
                        {inv.packageSlug} · {inv.billingCycle} · {inv.paymentMethod}
                      </td>
                      <td className="py-2.5 px-3 text-right">${inv.amountUsd.toFixed(2)}</td>
                      <td className="py-2.5 px-3 uppercase">{inv.status}</td>
                      <td className="py-2.5 px-3 text-slate-500">{formatTimestamp(inv.createdAt)}</td>
                      <td className="py-2.5 px-3 text-right font-sans space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setPreviewInvoice(inv)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-sky-500/35 bg-sky-500/10 text-xs font-medium text-sky-700 dark:text-sky-200 hover:bg-sky-500/20"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadBillingInvoicePdf(inv, activeLetterhead, defaultSignatory)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          PDF
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            exportBillingInvoiceDocx(inv, activeLetterhead || undefined, defaultSignatory)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          DOCX
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <InvoicePreviewModal
            record={previewInvoice}
            letterhead={activeLetterhead}
            fallbackSignatory={defaultSignatory}
            canEditSignatory={false}
            onClose={() => setPreviewInvoice(null)}
          />
        </section>
      )}

      {/* TAB 3: Announcements & Changelog */}
      {tab === 'changelog' && (
        <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Platform Announcements &amp; What&apos;s New
          </h3>
          {announcements.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No active announcements right now.</p>
          ) : (
            <div className="space-y-3">
              {announcements.map((a) => (
                <div key={a.id} className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.08] space-y-1">
                  <div className="text-[11px] font-mono text-sky-600 dark:text-sky-300 uppercase">
                    {a.type} {a.versionTag ? `· ${a.versionTag}` : ''} · {formatTimestamp(a.createdAt)}
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">{a.title}</h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{a.message}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 4: Bugs & Feature Voting Board */}
      {tab === 'feedback' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleCreateFeedback} className="lg:col-span-5 p-5 rounded-xl qb-panel space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Submit Bug Report or Feature Idea
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={fbKind}
                onChange={(e) => setFbKind(e.target.value as 'bug' | 'feature')}
                className="px-2.5 py-2 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="feature">Feature Request</option>
                <option value="bug">Bug Report (QA)</option>
              </select>
              <select
                value={fbSeverity}
                onChange={(e) => setFbSeverity(e.target.value as FeedbackItemDto['severity'])}
                className="px-2.5 py-2 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="low">Low Impact</option>
                <option value="medium">Medium Impact</option>
                <option value="high">High Impact</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <input
              type="text"
              required
              value={fbTitle}
              onChange={(e) => setFbTitle(e.target.value)}
              placeholder="Short summary title..."
              className="w-full px-3 py-2 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            />
            <textarea
              rows={4}
              required
              value={fbDescription}
              onChange={(e) => setFbDescription(e.target.value)}
              placeholder="Describe steps to reproduce or feature workflow..."
              className="w-full px-3 py-2 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 resize-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 text-slate-950 font-semibold hover:bg-sky-400"
            >
              <Plus className="w-3.5 h-3.5" />
              Post to Board
            </button>
          </form>

          <section className="lg:col-span-7 p-5 rounded-xl qb-panel space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Community &amp; AppTester Feedback Queue ({feedbackItems.length})
            </h3>
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {feedbackItems.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  No submissions yet. Be the first to suggest an improvement or log a QA report!
                </p>
              ) : (
                feedbackItems.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1 flex-1">
                      <div className="text-[11px] font-mono text-slate-500">
                        <span className={item.kind === 'bug' ? 'text-rose-500 font-semibold' : 'text-sky-500 font-semibold'}>
                          {item.kind.toUpperCase()}
                        </span>{' '}
                        · {item.status.replace('_', ' ').toUpperCase()} · {item.authorRole}
                      </div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">{item.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleVote(item.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono shrink-0 ${
                        item.hasVoted
                          ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300 font-semibold'
                          : 'border-slate-300 dark:border-white/[0.12] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      {item.upvotes}
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 5: Live Legal & FAQ Docs */}
      {tab === 'legal' && (
        <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/[0.08] pb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Platform Policies, Risk Disclaimers &amp; FAQ
            </h3>
            <div className="inline-flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] text-xs">
              {cmsDocs.map((d) => (
                <button
                  key={d.slug}
                  type="button"
                  onClick={() => setSelectedDocSlug(d.slug)}
                  className={`px-3 py-1 rounded capitalize ${
                    selectedDocSlug === d.slug
                      ? 'bg-white dark:bg-[#141E30] text-sky-600 dark:text-sky-300 font-semibold'
                      : 'text-slate-500'
                  }`}
                >
                  {d.slug}
                </button>
              ))}
            </div>
          </div>

          {activeDoc ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 font-mono">
                <span>{activeDoc.title}</span>
                <span>
                  Version {activeDoc.version} · Updated {formatTimestamp(activeDoc.updatedAt)}
                </span>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700 dark:text-slate-200 p-4 rounded-lg qb-subpanel">
                {activeDoc.content}
              </pre>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Loading documents...</p>
          )}
        </section>
      )}
    </div>
  );
};
