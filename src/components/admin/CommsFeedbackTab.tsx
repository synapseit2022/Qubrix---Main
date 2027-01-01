import React, { useCallback, useEffect, useState } from 'react';
import { Bug, Megaphone, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import { formatTimestamp } from '../../utils/format.ts';
import type { AnnouncementDto, FeedbackItemDto } from '../../types/management.ts';

export const CommsFeedbackTab: React.FC = () => {
  const { getToken } = useAuth();
  const [announcements, setAnnouncements] = useState<AnnouncementDto[]>([]);
  const [feedbackItems, setFeedbackItems] = useState<FeedbackItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Create announcement form
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [type, setType] = useState<AnnouncementDto['type']>('banner');
  const [severity, setSeverity] = useState<AnnouncementDto['severity']>('info');
  const [audience, setAudience] = useState<AnnouncementDto['targetAudience']>('all');
  const [versionTag, setVersionTag] = useState('');

  // Triage filter
  const [kindFilter, setKindFilter] = useState<'all' | 'bug' | 'feature'>('all');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/admin/announcements', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load communications & feedback');
      setAnnouncements(json.announcements || []);
      setFeedbackItems(json.feedback || []);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to load announcements.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/admin/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title,
          message,
          type,
          severity,
          targetAudience: audience,
          versionTag,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Publish failed');
      setTitle('');
      setMessage('');
      setVersionTag('');
      setNotice('Announcement published.');
      await loadData();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to publish.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (a: AnnouncementDto) => {
    setBusy(true);
    try {
      const token = await getToken();
      await siteFetch(`/api/admin/announcements/${a.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ isActive: !a.isActive }),
      });
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAnnouncement = async (id: number) => {
    setBusy(true);
    try {
      const token = await getToken();
      await siteFetch(`/api/admin/announcements/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleTriageFeedback = async (
    item: FeedbackItemDto,
    status: FeedbackItemDto['status']
  ) => {
    setBusy(true);
    try {
      const token = await getToken();
      await siteFetch(`/api/admin/feedback/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      });
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const filteredFeedback = feedbackItems.filter(
    (f) => kindFilter === 'all' || f.kind === kindFilter
  );

  return (
    <div className="space-y-6">
      <section className="p-5 sm:p-6 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-sky-500 dark:text-sky-400" />
            Announcements, Changelog &amp; AppTester Feedback Board
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Publish targeted banners &amp; release changelogs by tier, and triage bug reports or upvoted feature requests.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </section>

      {notice && (
        <div className="px-4 py-2.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-xs text-sky-700 dark:text-sky-200">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Announcements & Changelog Manager */}
        <section className="xl:col-span-6 p-5 rounded-xl qb-panel space-y-4">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Targeted Announcements &amp; Changelog ({announcements.length})
          </h4>

          <form onSubmit={handlePublish} className="space-y-2.5 p-3.5 rounded-lg qb-subpanel text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={type}
                onChange={(e) => setType(e.target.value as AnnouncementDto['type'])}
                className="px-2.5 py-1.5 bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="banner">Top Banner Alert</option>
                <option value="changelog">Changelog Entry</option>
                <option value="notice">Portal Notice</option>
              </select>
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value as AnnouncementDto['targetAudience'])}
                className="px-2.5 py-1.5 bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="all">Audience: All Users</option>
                <option value="free">Audience: Free Tier</option>
                <option value="pro">Audience: Pro Tier</option>
                <option value="vip">Audience: VIP Tier</option>
                <option value="staff">Audience: Staff &amp; Testers</option>
              </select>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as AnnouncementDto['severity'])}
                className="px-2.5 py-1.5 bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="info">Tone: Info (Blue)</option>
                <option value="success">Tone: Release (Emerald)</option>
                <option value="warning">Tone: Alert (Amber)</option>
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Headline..."
                className="sm:col-span-2 px-3 py-1.5 bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={versionTag}
                onChange={(e) => setVersionTag(e.target.value)}
                placeholder="Tag (e.g. v3.2.0)"
                className="px-3 py-1.5 font-mono bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <textarea
              rows={2}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Announcement details or changelog summary..."
              className="w-full px-3 py-1.5 bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100 resize-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-sky-500 text-slate-950 font-semibold hover:bg-sky-400"
            >
              <Plus className="w-3.5 h-3.5" />
              Publish Notice
            </button>
          </form>

          <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
            {announcements.map((a) => (
              <div key={a.id} className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                  <span className="text-sky-600 dark:text-sky-300 uppercase">
                    {a.type} · {a.targetAudience} {a.versionTag ? `· ${a.versionTag}` : ''}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(a)}
                      className={`px-2 py-0.5 rounded border text-[10px] font-semibold uppercase ${
                        a.isActive
                          ? 'border-emerald-500/35 text-emerald-600 dark:text-emerald-300'
                          : 'border-slate-300 dark:border-white/[0.15] text-slate-500'
                      }`}
                    >
                      {a.isActive ? 'Live' : 'Hidden'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAnnouncement(a.id)}
                      className="p-1 text-slate-400 hover:text-rose-500"
                      title="Delete announcement"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{a.title}</div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{a.message}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Bug Triage & Feature Voting Board */}
        <section className="xl:col-span-6 p-5 rounded-xl qb-panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Bug className="w-4 h-4 text-amber-500" />
              Bug Triage &amp; Feature Requests ({filteredFeedback.length})
            </h4>
            <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] text-xs">
              {(['all', 'bug', 'feature'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKindFilter(k)}
                  className={`px-2.5 py-1 rounded capitalize ${
                    kindFilter === k
                      ? 'bg-white dark:bg-[#141E30] text-sky-600 dark:text-sky-300 font-semibold'
                      : 'text-slate-500'
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
            {filteredFeedback.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                No bugs or feature requests submitted yet. AppTesters and members can submit items from Help &amp; Support.
              </div>
            ) : (
              filteredFeedback.map((item) => (
                <div key={item.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-slate-500">
                      <strong className={item.kind === 'bug' ? 'text-rose-500' : 'text-sky-500'}>
                        {item.kind.toUpperCase()}
                      </strong>{' '}
                      · {item.severity.toUpperCase()} · {item.upvotes} votes · by {item.authorEmail} ({item.authorRole})
                    </span>
                    <select
                      value={item.status}
                      disabled={busy}
                      onChange={(e) =>
                        handleTriageFeedback(item, e.target.value as FeedbackItemDto['status'])
                      }
                      className="px-2 py-1 text-[11px] bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded text-slate-900 dark:text-slate-100"
                    >
                      <option value="reported">Reported</option>
                      <option value="under_review">Under Review</option>
                      <option value="planned">Planned</option>
                      <option value="in_progress">In Progress</option>
                      <option value="shipped">Shipped</option>
                      <option value="declined">Declined</option>
                    </select>
                  </div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{item.title}</div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{item.description}</p>
                  <div className="text-[10px] font-mono text-slate-400">
                    {formatTimestamp(item.createdAt)} {item.environmentInfo ? `· ${item.environmentInfo}` : ''}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
