import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Mail, RefreshCw, Save, Search, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import type { CrmMemberRecordDto, CrmOverviewDto, MarketingAgencyDto } from '../../types/management.ts';

interface RetentionCrmTabProps {
  onOpenMailForMembers: (userIds: number[]) => void;
}

export const RetentionCrmTab: React.FC<RetentionCrmTabProps> = ({ onOpenMailForMembers }) => {
  const { getToken } = useAuth();
  const [crm, setCrm] = useState<CrmOverviewDto | null>(null);
  const [agencies, setAgencies] = useState<MarketingAgencyDto[]>([]);
  const [segment, setSegment] = useState<'all' | 'at_risk' | 'free_limit' | 'paid'>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<CrmMemberRecordDto | null>(null);
  const [tagsInput, setTagsInput] = useState('');
  const [leadSource, setLeadSource] = useState('');
  const [agencyId, setAgencyId] = useState<number | ''>('');
  const [notesInput, setNotesInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadCrm = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const [crmRes, agRes] = await Promise.all([
        siteFetch('/api/admin/crm', { headers: { Authorization: `Bearer ${token}` } }),
        siteFetch('/api/admin/agencies', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const crmJson = await crmRes.json();
      const agJson = await agRes.json().catch(() => ({ agencies: [] }));
      if (!crmRes.ok) throw new Error(crmJson.error || 'Failed to load CRM');
      setCrm(crmJson as CrmOverviewDto);
      setAgencies(agJson.agencies || []);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to load member CRM.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    loadCrm();
  }, [loadCrm]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (crm?.members || []).filter((m) => {
      if (segment === 'at_risk' && !m.isAtRisk) return false;
      if (segment === 'free_limit' && !(m.packageSlug === 'free' && m.dailyAiUsed >= 2)) return false;
      if (segment === 'paid' && m.packageSlug !== 'pro' && m.packageSlug !== 'vip') return false;
      if (!q) return true;
      return (
        m.email.toLowerCase().includes(q) ||
        (m.displayName || '').toLowerCase().includes(q) ||
        m.tags.some((t) => t.toLowerCase().includes(q)) ||
        m.leadSource.toLowerCase().includes(q)
      );
    });
  }, [crm, segment, query]);

  const openEditor = (m: CrmMemberRecordDto) => {
    setEditing(m);
    setTagsInput(m.tags.join(', '));
    setLeadSource(m.leadSource);
    setAgencyId(m.agencyId ?? '');
    setNotesInput(m.adminNotes);
  };

  const handleSaveCrm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/admin/crm/${editing.userId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          tags: tagsInput
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          leadSource,
          agencyId: agencyId === '' ? null : Number(agencyId),
          adminNotes: notesInput,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save CRM note');
      setFeedback(`Updated CRM profile for ${editing.email}.`);
      setEditing(null);
      await loadCrm();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to save CRM metadata.');
    } finally {
      setSaving(false);
    }
  };

  const exportCsv = () => {
    const header = ['Email', 'Name', 'Package', 'Role', 'DaysInactive', 'Tags', 'LeadSource', 'Agency', 'Alerts'];
    const rows = filtered.map((m) => [
      m.email,
      m.displayName || '',
      m.packageSlug,
      m.role,
      String(m.daysInactive),
      m.tags.join('; '),
      m.leadSource,
      m.agencyName || '',
      String(m.alertsCount),
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qubrix-crm-${segment}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <section className="p-5 sm:p-6 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <Users className="w-4 h-4 text-indigo-500 dark:text-indigo-400" />
            Member CRM, Funnel &amp; Retention Console
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track conversion drop-offs, spot 14+ day inactive accounts, tag VIP leads, attribute members to marketing agencies, and trigger win-back campaigns.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV ({filtered.length})
          </button>
          <button
            type="button"
            onClick={loadCrm}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </section>

      {feedback && (
        <div className="px-4 py-2.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-xs text-sky-700 dark:text-sky-200">
          {feedback}
        </div>
      )}

      {/* Conversion & Retention Funnel Strip */}
      {crm && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-slate-200 dark:bg-white/[0.06] rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.08]">
          {[
            { label: 'Signed Up', val: crm.funnel.signedUp, color: 'text-slate-900 dark:text-slate-50' },
            { label: '7D Active', val: crm.funnel.activeLast7d, color: 'text-sky-600 dark:text-sky-300' },
            { label: 'Free Limit Hits', val: crm.funnel.freeLimitExplorers, color: 'text-amber-600 dark:text-amber-300' },
            { label: 'Paid (Pro+VIP)', val: crm.funnel.paidMembers, color: 'text-emerald-600 dark:text-emerald-300' },
            { label: 'VIP Tier', val: crm.funnel.vipMembers, color: 'text-indigo-600 dark:text-indigo-300' },
            { label: 'At-Risk (14d+)', val: crm.funnel.atRiskMembers, color: 'text-rose-600 dark:text-rose-300' },
          ].map((k) => (
            <div key={k.label} className="p-4 bg-white dark:bg-[#080C14] space-y-1">
              <div className="text-[11px] text-slate-500">{k.label}</div>
              <div className={`text-xl font-mono font-bold tabular-nums ${k.color}`}>{k.val}</div>
            </div>
          ))}
        </div>
      )}

      {/* Segment Filter Bar + Inline Editor */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
          {(
            [
              { id: 'all', label: 'All Contacts' },
              { id: 'at_risk', label: 'At-Risk (14d+ Inactive)' },
              { id: 'free_limit', label: 'Free Quota Hitters' },
              { id: 'paid', label: 'Paid Subscribers' },
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSegment(s.id)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                segment === s.id
                  ? 'bg-white dark:bg-[#141E30] text-sky-600 dark:text-sky-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter email, tag, source..."
              className="pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>
          {filtered.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenMailForMembers(filtered.map((m) => m.userId))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400 whitespace-nowrap"
            >
              <Mail className="w-3.5 h-3.5" />
              Email Segment ({filtered.length})
            </button>
          )}
        </div>
      </div>

      {editing && (
        <form onSubmit={handleSaveCrm} className="p-5 rounded-xl qb-panel space-y-3 border border-sky-500/30">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Edit CRM Profile · {editing.email}
            </h4>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Tags (comma separated, e.g. VIP Whale, Influencer)"
              className="px-3 py-2 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={leadSource}
              onChange={(e) => setLeadSource(e.target.value)}
              placeholder="Lead Source (e.g. YouTube, Agency)"
              className="px-3 py-2 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            />
            <select
              value={agencyId}
              onChange={(e) => setAgencyId(e.target.value ? Number(e.target.value) : '')}
              className="px-3 py-2 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            >
              <option value="">No Attributed Agency</option>
              {agencies.map((a) => (
                <option key={a.id} value={a.id}>
                  Agency: {a.name} ({a.referralCode})
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              placeholder="Private admin CRM notes..."
              className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400"
            >
              <Save className="w-3.5 h-3.5" />
              Save Profile
            </button>
          </div>
        </form>
      )}

      {/* CRM Contacts Table */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel">
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-3">Member</th>
                <th className="py-2.5 px-3">Tier &amp; Activity</th>
                <th className="py-2.5 px-3">Tags &amp; Source</th>
                <th className="py-2.5 px-3">Private Note</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05]">
              {filtered.map((m) => (
                <tr key={m.userId} className="even:bg-slate-50/50 dark:even:bg-white/[0.02]">
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{m.email}</div>
                    <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {m.alertsCount} alerts · {m.watchlistsCount} lists
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    <div className="text-sky-600 dark:text-sky-300 font-semibold uppercase">
                      {m.packageSlug}
                    </div>
                    <div className={`text-[11px] ${m.isAtRisk ? 'text-rose-500 font-semibold' : 'text-slate-500'}`}>
                      {m.daysInactive}d inactive {m.isAtRisk ? '· AT RISK' : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="text-slate-800 dark:text-slate-200">
                      {m.tags.length > 0 ? m.tags.join(' · ') : 'Untagged'}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {m.leadSource}
                      {m.agencyName ? ` · ${m.agencyName}` : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 max-w-[200px] truncate text-slate-500 dark:text-slate-400">
                    {m.adminNotes || '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openEditor(m)}
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-white/[0.12] text-[11px] font-medium text-slate-700 dark:text-slate-200"
                    >
                      Edit CRM
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenMailForMembers([m.userId])}
                      className="px-2.5 py-1 rounded border border-sky-500/35 bg-sky-500/10 text-[11px] font-medium text-sky-700 dark:text-sky-300"
                    >
                      Win-Back
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
