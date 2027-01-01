import React, { useCallback, useEffect, useState } from 'react';
import { FileText, KeyRound, LogOut, RefreshCw, Save, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import { formatTimestamp } from '../../utils/format.ts';
import type {
  CmsDocumentDto,
  RolePermissionMatrixRowDto,
  UserSessionRecordDto,
} from '../../types/management.ts';

export const SecurityCmsTab: React.FC = () => {
  const { getToken } = useAuth();
  const [sessions, setSessions] = useState<UserSessionRecordDto[]>([]);
  const [roleMatrix, setRoleMatrix] = useState<RolePermissionMatrixRowDto[]>([]);
  const [cmsDocs, setCmsDocs] = useState<CmsDocumentDto[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<CmsDocumentDto['slug']>('terms');
  const [docTitle, setDocTitle] = useState('');
  const [docVersion, setDocVersion] = useState('1.0');
  const [docContent, setDocContent] = useState('');
  const [requireReaccept, setRequireReaccept] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const syncEditorFromDoc = useCallback((doc: CmsDocumentDto | undefined) => {
    if (!doc) return;
    setDocTitle(doc.title);
    setDocVersion(doc.version);
    setDocContent(doc.content);
    setRequireReaccept(doc.requireReaccept);
  }, []);

  const loadSecurity = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/admin/security', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load security & CMS');
      setSessions(json.sessions || []);
      setRoleMatrix(json.roleMatrix || []);
      const docs = (json.cmsDocs || []) as CmsDocumentDto[];
      setCmsDocs(docs);
      const current = docs.find((d) => d.slug === selectedSlug) || docs[0];
      if (current) {
        setSelectedSlug(current.slug);
        syncEditorFromDoc(current);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to load security settings.');
    } finally {
      setLoading(false);
    }
  }, [getToken, selectedSlug, syncEditorFromDoc]);

  useEffect(() => {
    loadSecurity();
  }, [loadSecurity]);

  const handleSelectDoc = (slug: CmsDocumentDto['slug']) => {
    setSelectedSlug(slug);
    syncEditorFromDoc(cmsDocs.find((d) => d.slug === slug));
  };

  const handleRevokeSession = async (s: UserSessionRecordDto) => {
    setBusy(true);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/admin/sessions/${s.id}/revoke`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to revoke session');
      setFeedback(`Revoked ${s.deviceLabel} session for ${s.userEmail}.`);
      await loadSecurity();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Revocation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRolePerm = async (
    row: RolePermissionMatrixRowDto,
    field: keyof Omit<RolePermissionMatrixRowDto, 'role' | 'label' | 'updatedAt'>
  ) => {
    if (row.role === 'admin') return;
    setBusy(true);
    try {
      const token = await getToken();
      const nextVal = !row[field];
      const res = await siteFetch(`/api/admin/role-permissions/${row.role}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ [field]: nextVal }),
      });
      if (!res.ok) throw new Error('Failed to update role capability');
      setRoleMatrix((prev) =>
        prev.map((r) => (r.role === row.role ? { ...r, [field]: nextVal } : r))
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Permission update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCmsDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/admin/cms/${selectedSlug}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: docTitle,
          version: docVersion,
          content: docContent,
          requireReaccept,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save document');
      setFeedback(`Saved "${docTitle}" (v${docVersion}).`);
      await loadSecurity();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to save CMS document.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="p-5 sm:p-6 rounded-xl qb-panel flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-500 dark:text-sky-400" />
            Security Sessions, Role Permissions &amp; Legal/FAQ CMS
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Inspect active logins with one-click force sign-out, configure staff role capabilities, and edit live Terms, Privacy, Disclaimer, and FAQ docs.
          </p>
        </div>
        <button
          type="button"
          onClick={loadSecurity}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </section>

      {feedback && (
        <div className="px-4 py-2.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-xs text-sky-700 dark:text-sky-200">
          {feedback}
        </div>
      )}

      {/* Active User Sessions */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-3">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-amber-500" />
          Active Member Sessions &amp; Force Sign-Out ({sessions.length})
        </h4>
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08] max-h-72 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500 dark:text-slate-400">
                <th className="py-2 px-3">Account</th>
                <th className="py-2 px-3">Device</th>
                <th className="py-2 px-3">IP Address</th>
                <th className="py-2 px-3">Last Seen</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] font-mono tabular-nums">
              {sessions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500 font-sans">
                    No active session logs recorded yet.
                  </td>
                </tr>
              ) : (
                sessions.map((s) => (
                  <tr key={s.id} className="even:bg-slate-50/50 dark:even:bg-white/[0.02]">
                    <td className="py-2 px-3 font-sans">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{s.userEmail}</span>
                      <span className="ml-1.5 text-[10px] uppercase text-sky-600 dark:text-sky-300">
                        {s.userRole}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-sans text-slate-700 dark:text-slate-300">{s.deviceLabel}</td>
                    <td className="py-2 px-3 text-slate-500">{s.ipAddress}</td>
                    <td className="py-2 px-3 text-slate-500 whitespace-nowrap">{formatTimestamp(s.lastSeenAt)}</td>
                    <td className="py-2 px-3 uppercase font-semibold">
                      <span className={s.isRevoked ? 'text-rose-500' : 'text-emerald-500'}>
                        {s.isRevoked ? 'REVOKED' : 'ACTIVE'}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-sans">
                      {!s.isRevoked && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRevokeSession(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-500/35 bg-rose-500/10 text-[10px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20"
                        >
                          <LogOut className="w-3 h-3" />
                          Force Logout
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Role Permissions Matrix */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-3">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Role Operations Permissions Matrix
        </h4>
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-3">Role</th>
                <th className="py-2.5 px-3 text-center">Tickets</th>
                <th className="py-2.5 px-3 text-center">View Billing</th>
                <th className="py-2.5 px-3 text-center">Refunds</th>
                <th className="py-2.5 px-3 text-center">Agencies</th>
                <th className="py-2.5 px-3 text-center">CRM</th>
                <th className="py-2.5 px-3 text-center">Comms</th>
                <th className="py-2.5 px-3 text-center">Security</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05]">
              {roleMatrix.map((row) => (
                <tr key={row.role} className="even:bg-slate-50/50 dark:even:bg-white/[0.02]">
                  <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100">
                    {row.label}
                  </td>
                  {(
                    [
                      'canManageTickets',
                      'canViewBilling',
                      'canIssueRefunds',
                      'canManageAgencies',
                      'canManageCrm',
                      'canPublishComms',
                      'canManageSecurity',
                    ] as const
                  ).map((field) => (
                    <td key={field} className="py-2.5 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={row[field]}
                        disabled={busy || row.role === 'admin'}
                        onChange={() => handleToggleRolePerm(row, field)}
                        className="h-4 w-4 accent-sky-500 cursor-pointer disabled:opacity-50"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Legal, FAQ & Brand CMS Editor */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <FileText className="w-4 h-4 text-emerald-500" />
            Legal, FAQ &amp; Brand Content Manager (CMS)
          </h4>
          <div className="inline-flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] text-xs">
            {cmsDocs.map((d) => (
              <button
                key={d.slug}
                type="button"
                onClick={() => handleSelectDoc(d.slug)}
                className={`px-3 py-1 rounded capitalize ${
                  selectedSlug === d.slug
                    ? 'bg-white dark:bg-[#141E30] text-sky-600 dark:text-sky-300 font-semibold'
                    : 'text-slate-500'
                }`}
              >
                {d.slug}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSaveCmsDoc} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="Document Title"
              className="sm:col-span-2 px-3 py-2 bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              required
              value={docVersion}
              onChange={(e) => setDocVersion(e.target.value)}
              placeholder="Version (e.g. 2.1)"
              className="px-3 py-2 font-mono bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>
          <textarea
            rows={7}
            required
            value={docContent}
            onChange={(e) => setDocContent(e.target.value)}
            className="w-full px-3 py-2.5 font-mono text-xs leading-relaxed bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={requireReaccept}
                onChange={(e) => setRequireReaccept(e.target.checked)}
                className="accent-sky-500"
              />
              Flag members for policy re-acceptance notice
            </label>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400"
            >
              <Save className="w-3.5 h-3.5" />
              Save Published Document
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
