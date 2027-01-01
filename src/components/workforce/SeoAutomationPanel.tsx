import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { erpRequest } from '../enterprise/erpApi.ts';

interface SeoProjectRow {
  id: number;
  domain: string;
  targetUrl: string;
  department: string;
  notes: string;
  lastAuditScore: number | null;
  lastAuditedAt: string | null;
}

interface SeoKeywordRow {
  id: number;
  projectId: number;
  keyword: string;
  intent: string;
  cluster: string;
  searchVolume: number | null;
  difficulty: number | null;
  cpcUsd: number | null;
  currentRank: number | null;
  previousRank: number | null;
}

interface SeoAuditRow {
  id: number;
  projectId: number;
  url: string;
  httpStatus: number | null;
  score: number;
  title: string;
  metaDescription: string;
  h1Count: number;
  h2Count: number;
  canonicalUrl: string;
  robotsOk: boolean;
  sitemapOk: boolean;
  internalLinks: number;
  externalLinks: number;
  wordCount: number;
  readabilityScore: number;
  issuesJson: Array<{ severity: string; code: string; message: string }>;
  recommendationsJson: string[];
  approvalQueueId: number | null;
  auditedByEmail: string;
  createdAt: string;
}

interface SeoOverview {
  summary: {
    totalWebsites: number;
    totalAudits: number;
    totalIssues: number;
    totalKeywords: number;
    improvedKeywords: number;
    declinedKeywords: number;
  };
  projects: SeoProjectRow[];
  keywords: SeoKeywordRow[];
  audits: SeoAuditRow[];
}

interface AiAutoSeoResult {
  projectId: number;
  domain: string;
  url: string;
  model: string;
  detectedTopics: string[];
  keywordsSaved: number;
  keywords: Array<{
    keyword: string;
    intent: string;
    cluster: string;
    priority: string;
    whyItRanks: string;
  }>;
  optimizedTitle: string;
  optimizedMetaDescription: string;
  recommendedH1: string;
  contentIdeas: string[];
  technicalFixes: string[];
  schemaMarkupSuggestion: string;
  approvalQueueId: number | null;
}

export interface SeoAutomationPanelProps {
  companyId: number;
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

export const SeoAutomationPanel: React.FC<SeoAutomationPanelProps> = ({
  companyId,
  onNotify,
  onJumpToApprovals,
  onDataChanged,
}) => {
  const { getToken } = useAuth();
  const [data, setData] = useState<SeoOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [auditingId, setAuditingId] = useState<number | null>(null);
  const [autoSeoBusyId, setAutoSeoBusyId] = useState<number | null>(null);
  const [autoSeoResult, setAutoSeoResult] = useState<AiAutoSeoResult | null>(null);
  const [selectedAuditId, setSelectedAuditId] = useState<number | null>(null);

  // Add project form
  const [targetUrl, setTargetUrl] = useState('');
  const [dept, setDept] = useState('Marketing');
  const [notes, setNotes] = useState('');

  // Add/update keyword form
  const [kwProjectId, setKwProjectId] = useState('');
  const [kwText, setKwText] = useState('');
  const [kwIntent, setKwIntent] = useState('informational');
  const [kwCluster, setKwCluster] = useState('Core');
  const [kwVolume, setKwVolume] = useState('');
  const [kwRank, setKwRank] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await erpRequest<SeoOverview>(getToken, companyId, '/seo/overview');
      setData(res);
      if (res.projects.length > 0 && !res.projects.some((p) => String(p.id) === kwProjectId)) {
        setKwProjectId(String(res.projects[0].id));
      }
      if (!selectedAuditId && res.audits.length > 0) {
        setSelectedAuditId(res.audits[0].id);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load SEO overview', 'err');
    } finally {
      setLoading(false);
    }
  }, [getToken, companyId, kwProjectId, selectedAuditId, onNotify]);

  useEffect(() => {
    loadOverview();
  }, [companyId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAddProject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await erpRequest<{ project: SeoProjectRow }>(getToken, companyId, '/seo/projects', {
        method: 'POST',
        body: JSON.stringify({ targetUrl, department: dept, notes }),
      });
      setTargetUrl('');
      setNotes('');
      setKwProjectId(String(res.project.id));
      onNotify(`Added website ${res.project.domain}.`);
      loadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not add website', 'err');
    }
  };

  const handleRunAudit = async (projectId: number) => {
    setAuditingId(projectId);
    try {
      const res = await erpRequest<{ audit: SeoAuditRow }>(
        getToken,
        companyId,
        `/seo/projects/${projectId}/audit`,
        { method: 'POST' }
      );
      setSelectedAuditId(res.audit.id);
      onNotify(
        `Live audit finished: score ${res.audit.score}/100${
          res.audit.approvalQueueId ? ` (fixes queued as #${res.audit.approvalQueueId})` : ''
        }.`
      );
      loadOverview();
      onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'SEO audit failed', 'err');
    } finally {
      setAuditingId(null);
    }
  };

  const handleRunAutoSeo = async (projectId: number) => {
    setAutoSeoBusyId(projectId);
    try {
      const res = await erpRequest<AiAutoSeoResult>(
        getToken,
        companyId,
        `/seo/projects/${projectId}/auto-optimize`,
        { method: 'POST' }
      );
      setAutoSeoResult(res);
      onNotify(
        `AI discovered ${res.detectedTopics.length} topic(s) and auto-added ${res.keywordsSaved} target keywords for ${res.domain}.`
      );
      loadOverview();
      onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'AI Auto-SEO failed', 'err');
    } finally {
      setAutoSeoBusyId(null);
    }
  };

  const handleSaveKeyword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kwProjectId || !kwText.trim()) return;
    try {
      await erpRequest(getToken, companyId, '/seo/keywords', {
        method: 'POST',
        body: JSON.stringify({
          projectId: Number(kwProjectId),
          keyword: kwText.trim(),
          intent: kwIntent,
          cluster: kwCluster,
          searchVolume: kwVolume !== '' ? Number(kwVolume) : undefined,
          currentRank: kwRank !== '' ? Number(kwRank) : undefined,
        }),
      });
      setKwText('');
      setKwVolume('');
      setKwRank('');
      onNotify('Keyword saved to tracker.');
      loadOverview();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save keyword', 'err');
    }
  };

  const activeAudit =
    data?.audits.find((a) => a.id === selectedAuditId) || data?.audits[0] || null;
  const s = data?.summary;

  return (
    <div className="space-y-4">
      {/* Header & KPIs */}
      <section className={`${CARD} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-slate-50">
              <Globe className="w-4 h-4 text-cyan-500" /> AI SEO Automation Center
            </h3>
            <p className="text-[11px] text-slate-500">
              Live technical HTTP audits with SSRF protection. Recommendations queue for approval and never modify external sites.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onJumpToApprovals} className={BTN_SEC}>
              <ShieldCheck className="w-3.5 h-3.5 text-cyan-500" /> Approval Queue
            </button>
            <button type="button" onClick={loadOverview} className={BTN_SEC} title="Refresh">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3">
            <div className="text-[10px] uppercase text-slate-500">Websites Tracked</div>
            <div className="text-base font-bold tabular-nums">{s?.totalWebsites ?? '—'}</div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3">
            <div className="text-[10px] uppercase text-slate-500">Audits / Issues</div>
            <div className="text-base font-bold tabular-nums">
              {s ? `${s.totalAudits} / ${s.totalIssues}` : '—'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3">
            <div className="text-[10px] uppercase text-slate-500">Tracked Keywords</div>
            <div className="text-base font-bold tabular-nums">{s?.totalKeywords ?? '—'}</div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3">
            <div className="text-[10px] uppercase text-slate-500">Rank Movement</div>
            <div className="text-base font-bold tabular-nums flex items-center gap-2">
              <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                <TrendingUp className="w-3.5 h-3.5" /> {s?.improvedKeywords ?? 0}
              </span>
              <span className="inline-flex items-center gap-0.5 text-rose-600 dark:text-rose-400">
                <TrendingDown className="w-3.5 h-3.5" /> {s?.declinedKeywords ?? 0}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Register Website */}
      <form onSubmit={handleAddProject} className={`${CARD} grid sm:grid-cols-4 gap-2`}>
        <input
          className={`${INPUT} sm:col-span-2`}
          placeholder="Public website URL (e.g. https://example.com)"
          value={targetUrl}
          onChange={(e) => setTargetUrl(e.target.value)}
          required
        />
        <input
          className={INPUT}
          placeholder="Department"
          value={dept}
          onChange={(e) => setDept(e.target.value)}
        />
        <button type="submit" className={`${BTN} justify-center`}>
          <Plus className="w-3.5 h-3.5" /> Add Website
        </button>
      </form>

      {/* Websites & Latest Audit Split */}
      <div className="grid lg:grid-cols-12 gap-4">
        <div className={`${CARD} lg:col-span-5 space-y-2.5`}>
          <h4 className="text-xs font-bold uppercase text-slate-500">
            Websites ({data?.projects.length || 0})
          </h4>
          {!data?.projects.length && (
            <p className="text-xs text-slate-500 py-6 text-center">
              Add a public website URL above to run your first live technical SEO audit.
            </p>
          )}
          <div className="space-y-2">
            {(data?.projects || []).map((p) => (
              <div
                key={p.id}
                className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3 text-xs space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-slate-100 truncate">{p.domain}</div>
                    <div className="text-[10.5px] text-slate-500 truncate">{p.targetUrl}</div>
                  </div>
                  <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-bold tabular-nums ${
                    p.lastAuditScore === null
                      ? 'bg-slate-200 dark:bg-white/[0.08] text-slate-500'
                      : p.lastAuditScore >= 80
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : p.lastAuditScore >= 55
                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                  }`}>
                    {p.lastAuditScore !== null ? `${p.lastAuditScore}/100` : 'Not run'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10.5px] text-slate-500">
                    {p.lastAuditedAt ? `Audited ${new Date(p.lastAuditedAt).toLocaleString()}` : p.department}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={autoSeoBusyId === p.id || auditingId === p.id}
                      onClick={() => handleRunAutoSeo(p.id)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition disabled:opacity-50"
                      title="Automatically discover topics, target keywords, and ranking fixes using AI"
                    >
                      <Sparkles className={`w-3 h-3 ${autoSeoBusyId === p.id ? 'animate-spin' : ''}`} />
                      {autoSeoBusyId === p.id ? 'Analyzing…' : 'AI Auto-SEO'}
                    </button>
                    <button
                      type="button"
                      disabled={auditingId === p.id || autoSeoBusyId === p.id}
                      onClick={() => handleRunAudit(p.id)}
                      className={BTN}
                    >
                      <Search className={`w-3 h-3 ${auditingId === p.id ? 'animate-pulse' : ''}`} />
                      {auditingId === p.id ? 'Auditing…' : 'Run Live Audit'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className={`${CARD} lg:col-span-7 space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase text-slate-500">Technical Audit Findings</h4>
            {(data?.audits.length || 0) > 1 && (
              <select
                className="px-2 py-1 text-[11px] rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12]"
                value={activeAudit?.id || ''}
                onChange={(e) => setSelectedAuditId(Number(e.target.value))}
              >
                {data?.audits.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.url} — {a.score}/100 ({new Date(a.createdAt).toLocaleDateString()})
                  </option>
                ))}
              </select>
            )}
          </div>

          {!activeAudit ? (
            <p className="text-xs text-slate-500 py-10 text-center">
              Run a live audit on any website to inspect technical SEO signals and queued recommendations.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.07] p-2.5">
                  <div className="text-[10px] text-slate-500">Score</div>
                  <div className="text-base font-bold tabular-nums text-cyan-600 dark:text-cyan-400">
                    {activeAudit.score}/100
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.07] p-2.5">
                  <div className="text-[10px] text-slate-500">HTTP Status</div>
                  <div className="text-base font-bold tabular-nums">{activeAudit.httpStatus ?? '—'}</div>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.07] p-2.5">
                  <div className="text-[10px] text-slate-500">Word Count</div>
                  <div className="text-base font-bold tabular-nums">{activeAudit.wordCount.toLocaleString()}</div>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.07] p-2.5">
                  <div className="text-[10px] text-slate-500">Readability</div>
                  <div className="text-base font-bold tabular-nums">{activeAudit.readabilityScore}/100</div>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-2 text-[11.5px]">
                <div className="rounded-lg border border-slate-200 dark:border-white/[0.07] p-2.5 space-y-1">
                  <div><strong>Title:</strong> {activeAudit.title || <span className="text-rose-500">Missing</span>}</div>
                  <div><strong>Meta Desc:</strong> {activeAudit.metaDescription || <span className="text-rose-500">Missing</span>}</div>
                  <div><strong>Canonical:</strong> {activeAudit.canonicalUrl || <span className="text-amber-500">Missing</span>}</div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-white/[0.07] p-2.5 space-y-1">
                  <div><strong>Headings:</strong> {activeAudit.h1Count} H1 · {activeAudit.h2Count} H2</div>
                  <div><strong>Links:</strong> {activeAudit.internalLinks} internal · {activeAudit.externalLinks} external</div>
                  <div className="flex items-center gap-3">
                    <span className={`inline-flex items-center gap-1 ${activeAudit.robotsOk ? 'text-emerald-600' : 'text-rose-500'}`}>
                      {activeAudit.robotsOk ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                      robots.txt
                    </span>
                    <span className={`inline-flex items-center gap-1 ${activeAudit.sitemapOk ? 'text-emerald-600' : 'text-rose-500'}`}>
                      {activeAudit.sitemapOk ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                      sitemap.xml
                    </span>
                  </div>
                </div>
              </div>

              {activeAudit.issuesJson?.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase text-slate-500">Detected Issues ({activeAudit.issuesJson.length})</div>
                  {activeAudit.issuesJson.map((iss, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-[11.5px] rounded-md px-2.5 py-1.5 border border-slate-200 dark:border-white/[0.07]">
                      <span className={`shrink-0 text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded ${
                        iss.severity === 'high'
                          ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                          : iss.severity === 'medium'
                          ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                          : 'bg-slate-200 dark:bg-white/[0.1] text-slate-600 dark:text-slate-300'
                      }`}>
                        {iss.severity}
                      </span>
                      <span>{iss.message}</span>
                    </div>
                  ))}
                </div>
              )}

              {activeAudit.recommendationsJson?.length > 0 && (
                <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/[0.06] p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase text-cyan-700 dark:text-cyan-300">
                      Recommended Fixes
                    </span>
                    {activeAudit.approvalQueueId && (
                      <button type="button" onClick={onJumpToApprovals} className="text-[11px] font-semibold underline text-cyan-600 dark:text-cyan-400">
                        View Approval #{activeAudit.approvalQueueId}
                      </button>
                    )}
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11.5px]">
                    {activeAudit.recommendationsJson.map((rec, idx) => (
                      <li key={idx}>{rec}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* AI Auto-SEO Plan & Discovered Topics */}
      {autoSeoResult && (
        <section className={`${CARD} space-y-4 border border-emerald-500/30`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-slate-50">
                <Sparkles className="w-4 h-4 text-emerald-500" />
                AI Auto-SEO Plan &amp; Discovered Topics — {autoSeoResult.domain}
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Auto-discovered {autoSeoResult.detectedTopics.length} topic(s) and saved{' '}
                <strong className="text-emerald-600 dark:text-emerald-400">{autoSeoResult.keywordsSaved}</strong>{' '}
                keywords directly to your Keyword Tracker below. Queued for review — no external site was modified.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-cyan-500/15 text-cyan-700 dark:text-cyan-300">
                {autoSeoResult.model}
              </span>
              {autoSeoResult.approvalQueueId && (
                <button
                  type="button"
                  onClick={onJumpToApprovals}
                  className={BTN_SEC}
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  Approval #{autoSeoResult.approvalQueueId}
                </button>
              )}
              <button
                type="button"
                onClick={() => setAutoSeoResult(null)}
                className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 px-1.5"
              >
                Dismiss
              </button>
            </div>
          </div>

          {autoSeoResult.detectedTopics.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[10.5px] font-bold uppercase text-slate-500">Discovered Core Topics</div>
              <div className="flex flex-wrap gap-1.5">
                {autoSeoResult.detectedTopics.map((topic, idx) => (
                  <span
                    key={idx}
                    className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25"
                  >
                    {topic}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="grid md:grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08] p-3 space-y-2">
              <div className="text-[10.5px] font-bold uppercase text-slate-500">Optimized Metadata &amp; Heading</div>
              <div>
                <div className="text-[10px] uppercase text-slate-500">Title Tag</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">{autoSeoResult.optimizedTitle}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-500">Meta Description</div>
                <div className="text-slate-700 dark:text-slate-300">{autoSeoResult.optimizedMetaDescription}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-500">Recommended H1</div>
                <div className="font-medium text-slate-900 dark:text-slate-100">{autoSeoResult.recommendedH1}</div>
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08] p-3 space-y-2">
              <div className="text-[10.5px] font-bold uppercase text-slate-500">Schema Markup Suggestion</div>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                {autoSeoResult.schemaMarkupSuggestion}
              </p>
            </div>
          </div>

          {autoSeoResult.keywords.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[10.5px] font-bold uppercase text-slate-500">
                Auto-Saved High-Intent Keywords ({autoSeoResult.keywords.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
                      <th className="py-1.5 pr-3">Keyword</th>
                      <th className="py-1.5 pr-3">Intent</th>
                      <th className="py-1.5 pr-3">Priority</th>
                      <th className="py-1.5">Why It Ranks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {autoSeoResult.keywords.map((kw, idx) => (
                      <tr key={idx} className="border-b border-slate-100 dark:border-white/[0.05]">
                        <td className="py-1.5 pr-3 font-semibold text-slate-900 dark:text-slate-100">{kw.keyword}</td>
                        <td className="py-1.5 pr-3 capitalize text-slate-500">{kw.intent}</td>
                        <td className="py-1.5 pr-3">
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            kw.priority === 'high'
                              ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                              : kw.priority === 'medium'
                              ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                              : 'bg-slate-200 dark:bg-white/[0.1] text-slate-600 dark:text-slate-300'
                          }`}>
                            {kw.priority}
                          </span>
                        </td>
                        <td className="py-1.5 text-slate-600 dark:text-slate-300">{kw.whyItRanks}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="grid md:grid-cols-2 gap-3 text-xs">
            {autoSeoResult.contentIdeas.length > 0 && (
              <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3 space-y-1.5">
                <div className="text-[10.5px] font-bold uppercase text-cyan-600 dark:text-cyan-400">
                  High-Impact Content Ideas
                </div>
                <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                  {autoSeoResult.contentIdeas.map((idea, idx) => (
                    <li key={idx}>{idea}</li>
                  ))}
                </ul>
              </div>
            )}
            {autoSeoResult.technicalFixes.length > 0 && (
              <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] p-3 space-y-1.5">
                <div className="text-[10.5px] font-bold uppercase text-amber-600 dark:text-amber-400">
                  Technical &amp; Performance Fixes
                </div>
                <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                  {autoSeoResult.technicalFixes.map((fix, idx) => (
                    <li key={idx}>{fix}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Keyword Tracker */}
      <section className={`${CARD} space-y-3`}>
        <h4 className="text-xs font-bold uppercase text-slate-500">Keyword Tracker ({data?.keywords.length || 0})</h4>
        <form onSubmit={handleSaveKeyword} className="grid sm:grid-cols-6 gap-2">
          <select className={INPUT} value={kwProjectId} onChange={(e) => setKwProjectId(e.target.value)}>
            {!data?.projects.length && <option value="">Add website first</option>}
            {(data?.projects || []).map((p) => (
              <option key={p.id} value={p.id}>{p.domain}</option>
            ))}
          </select>
          <input className={`${INPUT} sm:col-span-2`} placeholder="Keyword phrase" value={kwText} onChange={(e) => setKwText(e.target.value)} required />
          <select className={INPUT} value={kwIntent} onChange={(e) => setKwIntent(e.target.value)}>
            <option value="informational">Informational</option>
            <option value="commercial">Commercial</option>
            <option value="transactional">Transactional</option>
            <option value="navigational">Navigational</option>
          </select>
          <input className={INPUT} type="number" placeholder="Rank (#)" value={kwRank} onChange={(e) => setKwRank(e.target.value)} />
          <button type="submit" disabled={!kwProjectId} className={`${BTN} justify-center`}>Save Keyword</button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-white/[0.08]">
                <th className="py-2 pr-3">Keyword</th>
                <th className="py-2 pr-3">Intent</th>
                <th className="py-2 pr-3">Cluster</th>
                <th className="py-2 pr-3">Volume</th>
                <th className="py-2 pr-3">Current Rank</th>
                <th className="py-2">Previous</th>
              </tr>
            </thead>
            <tbody>
              {!data?.keywords.length && (
                <tr>
                  <td colSpan={6} className="py-5 text-center text-slate-500">No tracked keywords yet.</td>
                </tr>
              )}
              {(data?.keywords || []).map((k) => {
                const delta =
                  k.currentRank !== null && k.previousRank !== null ? k.previousRank - k.currentRank : 0;
                return (
                  <tr key={k.id} className="border-b border-slate-100 dark:border-white/[0.05]">
                    <td className="py-2 pr-3 font-semibold">{k.keyword}</td>
                    <td className="py-2 pr-3 capitalize text-slate-500">{k.intent}</td>
                    <td className="py-2 pr-3 text-slate-500">{k.cluster}</td>
                    <td className="py-2 pr-3 tabular-nums">{k.searchVolume !== null ? k.searchVolume.toLocaleString() : '—'}</td>
                    <td className="py-2 pr-3 tabular-nums font-semibold">
                      {k.currentRank !== null ? `#${k.currentRank}` : '—'}
                      {delta > 0 && <span className="ml-1 text-[10px] text-emerald-600">▲{delta}</span>}
                      {delta < 0 && <span className="ml-1 text-[10px] text-rose-600">▼{Math.abs(delta)}</span>}
                    </td>
                    <td className="py-2 tabular-nums text-slate-500">
                      {k.previousRank !== null ? `#${k.previousRank}` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
