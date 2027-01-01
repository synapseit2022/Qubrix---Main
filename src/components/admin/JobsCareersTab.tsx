import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Briefcase,
  Calendar,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import {
  DEFAULT_JOB_APPLICATION_FIELDS,
  EMPLOYMENT_TYPE_LABELS,
  EXPERIENCE_LEVEL_LABELS,
  JOB_EMAIL_TEMPLATES,
  JOB_STAGE_META,
  JobApplicationDto,
  JobApplicationFieldsConfig,
  JobApplicationStage,
  JobEmailTemplateKey,
  JobEmploymentType,
  JobExperienceLevel,
  JobPortalOverviewDto,
  JobPostingDto,
  JobQuestionDto,
  JobQuestionType,
  JobScreeningQuestion,
  JobStatus,
  JobWorkMode,
  WORK_MODE_LABELS,
} from '../../types/jobs.ts';

type InnerTab = 'applications' | 'roles' | 'qa' | 'templates';

const EMPTY_JOB_FORM = {
  id: undefined as number | undefined,
  title: '',
  department: 'Engineering',
  location: 'Remote (Global)',
  workMode: 'remote' as JobWorkMode,
  employmentType: 'full_time' as JobEmploymentType,
  experienceLevel: 'senior' as JobExperienceLevel,
  compensationRange: '',
  summary: '',
  description: '',
  responsibilitiesText: '',
  requirementsText: '',
  benefitsText: '',
  screeningQuestions: [] as JobScreeningQuestion[],
  applicationFields: { ...DEFAULT_JOB_APPLICATION_FIELDS } as JobApplicationFieldsConfig,
  status: 'open' as JobStatus,
  featured: false,
  applicationDeadline: '',
  headcount: 1,
};

function interpolatePreview(tpl: string, app: JobApplicationDto): string {
  const vars: Record<string, string> = {
    name: app.fullName,
    role: app.jobTitle,
    referenceCode: app.referenceCode,
    interviewTime: app.interviewScheduledAt || 'TBD — please reply with preferred slot',
    interviewLink: app.interviewLink || 'To be shared after confirming time',
  };
  return tpl.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k: string) => vars[k] ?? '');
}

function buildMailtoHref(to: string, subject: string, body: string): string {
  const cleanTo = to.replace(/[\r\n]/g, '').trim();
  const cleanSubject = subject.replace(/[\r\n]/g, ' ').trim();
  return `mailto:${encodeURIComponent(cleanTo)}?subject=${encodeURIComponent(cleanSubject)}&body=${encodeURIComponent(body)}`;
}

export const JobsCareersTab: React.FC = () => {
  const { getToken } = useAuth();
  const [innerTab, setInnerTab] = useState<InnerTab>('applications');
  const [data, setData] = useState<JobPortalOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Filters
  const [appSearch, setAppSearch] = useState('');
  const [appJobFilter, setAppJobFilter] = useState<string>('all');
  const [appStageFilter, setAppStageFilter] = useState<string>('all');
  const [qaFilter, setQaFilter] = useState<'all' | 'open' | 'answered' | 'hidden'>('all');

  // Job Editor Modal
  const [jobModalOpen, setJobModalOpen] = useState(false);
  const [jobForm, setJobForm] = useState({ ...EMPTY_JOB_FORM });
  const [jobSaving, setJobSaving] = useState(false);
  const [confirmDeleteJobId, setConfirmDeleteJobId] = useState<number | null>(null);

  // Application Review Drawer
  const [selectedApp, setSelectedApp] = useState<JobApplicationDto | null>(null);
  const [reviewStage, setReviewStage] = useState<JobApplicationStage>('new');
  const [reviewRating, setReviewRating] = useState<number | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewInterviewAt, setReviewInterviewAt] = useState('');
  const [reviewInterviewLink, setReviewInterviewLink] = useState('');
  const [reviewSaving, setReviewSaving] = useState(false);
  const [confirmDeleteAppId, setConfirmDeleteAppId] = useState<number | null>(null);
  const [selectedAppImageUrl, setSelectedAppImageUrl] = useState<string | null>(null);
  const [selectedAppImageLoading, setSelectedAppImageLoading] = useState(false);

  // Email Composer inside Application Drawer
  const [emailTpl, setEmailTpl] = useState<Exclude<JobEmailTemplateKey, 'question_reply'>>('shortlisted');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [emailSending, setEmailSending] = useState(false);

  // Q&A editing state
  const [editingQaId, setEditingQaId] = useState<number | null>(null);
  const [qaAnswerDraft, setQaAnswerDraft] = useState('');
  const [qaPublicDraft, setQaPublicDraft] = useState(true);
  const [qaStatusDraft, setQaStatusDraft] = useState<'open' | 'answered' | 'hidden'>('answered');
  const [qaSaving, setQaSaving] = useState(false);

  const showToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const authHeaders = useCallback(async (json = false): Promise<HeadersInit> => {
    const token = await getToken();
    const h: Record<string, string> = {};
    if (token) h.Authorization = `Bearer ${token}`;
    if (json) h['Content-Type'] = 'application/json';
    return h;
  }, [getToken]);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await authHeaders(false);
      const res = await siteFetch('/api/admin/jobs/overview', { headers });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Failed to load Job Portal overview.');
      setData(payload);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Unable to load Job Portal.');
    } finally {
      setLoading(false);
    }
  }, [authHeaders, showToast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    if (!selectedApp || !selectedApp.hasUploadedImage) {
      setSelectedAppImageUrl(null);
      setSelectedAppImageLoading(false);
      return;
    }
    setSelectedAppImageLoading(true);
    setSelectedAppImageUrl(null);
    (async () => {
      try {
        const headers = await authHeaders(false);
        const res = await siteFetch(`/api/admin/jobs/applications/${selectedApp.id}/image`, {
          headers,
        });
        if (!res.ok) throw new Error('Image unavailable');
        const blob = await res.blob();
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setSelectedAppImageUrl(objectUrl);
      } catch {
        if (active) setSelectedAppImageUrl(null);
      } finally {
        if (active) setSelectedAppImageLoading(false);
      }
    })();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selectedApp, authHeaders]);

  const openNewJobModal = () => {
    setJobForm({
      ...EMPTY_JOB_FORM,
      applicationFields: { ...DEFAULT_JOB_APPLICATION_FIELDS },
      screeningQuestions: [
        {
          id: `q_${Date.now().toString(36)}`,
          label: 'Why would you like to join Zorted Labs?',
          type: 'long_text',
          required: true,
        },
      ],
    });
    setJobModalOpen(true);
  };

  const openEditJobModal = (job: JobPostingDto) => {
    setJobForm({
      id: job.id,
      title: job.title,
      department: job.department,
      location: job.location,
      workMode: job.workMode,
      employmentType: job.employmentType,
      experienceLevel: job.experienceLevel,
      compensationRange: job.compensationRange,
      summary: job.summary,
      description: job.description,
      responsibilitiesText: job.responsibilities.join('\n'),
      requirementsText: job.requirements.join('\n'),
      benefitsText: job.benefits.join('\n'),
      screeningQuestions: job.screeningQuestions.map((q) => ({ ...q, options: q.options ? [...q.options] : undefined })),
      applicationFields: {
        ...DEFAULT_JOB_APPLICATION_FIELDS,
        ...(job.applicationFields ?? {}),
      },
      status: job.status,
      featured: job.featured,
      applicationDeadline: job.applicationDeadline,
      headcount: job.headcount,
    });
    setJobModalOpen(true);
  };

  const handleSaveJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (jobForm.title.trim().length < 3) {
      showToast('err', 'Job title must be at least 3 characters.');
      return;
    }
    setJobSaving(true);
    try {
      const headers = await authHeaders(true);
      const url = jobForm.id ? `/api/admin/jobs/${jobForm.id}` : '/api/admin/jobs';
      const method = jobForm.id ? 'PUT' : 'POST';
      const res = await siteFetch(url, {
        method,
        headers,
        body: JSON.stringify({
          title: jobForm.title.trim(),
          department: jobForm.department.trim(),
          location: jobForm.location.trim(),
          workMode: jobForm.workMode,
          employmentType: jobForm.employmentType,
          experienceLevel: jobForm.experienceLevel,
          compensationRange: jobForm.compensationRange.trim(),
          summary: jobForm.summary.trim(),
          description: jobForm.description.trim(),
          responsibilities: jobForm.responsibilitiesText,
          requirements: jobForm.requirementsText,
          benefits: jobForm.benefitsText,
          screeningQuestions: jobForm.screeningQuestions.filter((q) => q.label.trim()),
          applicationFields: jobForm.applicationFields,
          status: jobForm.status,
          featured: jobForm.featured,
          applicationDeadline: jobForm.applicationDeadline.trim(),
          headcount: Number(jobForm.headcount) || 1,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Failed to save role.');
      showToast('ok', jobForm.id ? 'Role updated.' : 'New role published!');
      setJobModalOpen(false);
      await loadOverview();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not save role.');
    } finally {
      setJobSaving(false);
    }
  };

  const handleDeleteJob = async (jobId: number) => {
    try {
      const headers = await authHeaders(false);
      const res = await siteFetch(`/api/admin/jobs/${jobId}`, { method: 'DELETE', headers });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Failed to delete role.');
      setConfirmDeleteJobId(null);
      showToast('ok', 'Role deleted.');
      await loadOverview();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleQuickJobStatus = async (job: JobPostingDto, status: JobStatus) => {
    try {
      const headers = await authHeaders(true);
      const res = await siteFetch(`/api/admin/jobs/${job.id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          title: job.title,
          department: job.department,
          location: job.location,
          workMode: job.workMode,
          employmentType: job.employmentType,
          experienceLevel: job.experienceLevel,
          compensationRange: job.compensationRange,
          summary: job.summary,
          description: job.description,
          responsibilities: job.responsibilities,
          requirements: job.requirements,
          benefits: job.benefits,
          screeningQuestions: job.screeningQuestions,
          status,
          featured: job.featured,
          applicationDeadline: job.applicationDeadline,
          headcount: job.headcount,
        }),
      });
      if (!res.ok) throw new Error('Could not update role status.');
      showToast('ok', `${job.title} marked ${status}.`);
      await loadOverview();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const addScreeningQuestion = () => {
    setJobForm((prev) => ({
      ...prev,
      screeningQuestions: [
        ...prev.screeningQuestions,
        {
          id: `q_${Date.now().toString(36)}_${prev.screeningQuestions.length + 1}`,
          label: '',
          type: 'short_text',
          required: false,
        },
      ],
    }));
  };

  const updateScreeningQuestion = (idx: number, patch: Partial<JobScreeningQuestion>) => {
    setJobForm((prev) => ({
      ...prev,
      screeningQuestions: prev.screeningQuestions.map((q, i) =>
        i === idx ? { ...q, ...patch } : q
      ),
    }));
  };

  const removeScreeningQuestion = (idx: number) => {
    setJobForm((prev) => ({
      ...prev,
      screeningQuestions: prev.screeningQuestions.filter((_, i) => i !== idx),
    }));
  };

  const applyEmailTemplate = useCallback(
    (tplKey: Exclude<JobEmailTemplateKey, 'question_reply'>, app: JobApplicationDto) => {
      setEmailTpl(tplKey);
      const tpl = JOB_EMAIL_TEMPLATES[tplKey];
      setEmailSubject(interpolatePreview(tpl.subject, app));
      setEmailBody(interpolatePreview(tpl.bodyText, app));
    },
    []
  );

  const openApplicationDrawer = (app: JobApplicationDto) => {
    setSelectedApp(app);
    setReviewStage(app.stage);
    setReviewRating(app.rating);
    setReviewNotes(app.adminNotes);
    setReviewInterviewAt(app.interviewScheduledAt);
    setReviewInterviewLink(app.interviewLink);
    setConfirmDeleteAppId(null);
    applyEmailTemplate('shortlisted', app);
  };

  const handleSaveReview = async () => {
    if (!selectedApp) return;
    setReviewSaving(true);
    try {
      const headers = await authHeaders(true);
      const res = await siteFetch(`/api/admin/jobs/applications/${selectedApp.id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          stage: reviewStage,
          rating: reviewRating,
          adminNotes: reviewNotes,
          interviewScheduledAt: reviewInterviewAt,
          interviewLink: reviewInterviewLink,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Failed to save review.');
      setSelectedApp(payload.application);
      showToast('ok', 'Application review saved.');
      await loadOverview();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Unable to save review.');
    } finally {
      setReviewSaving(false);
    }
  };

  const copyText = useCallback(
    async (text: string, label: string) => {
      try {
        await navigator.clipboard.writeText(text);
        showToast('ok', `Copied ${label}.`);
      } catch {
        showToast('err', `Could not copy ${label} automatically.`);
      }
    },
    [showToast]
  );

  const handleLogApplicantEmailTemplate = async () => {
    if (!selectedApp) return;
    if (!emailSubject.trim() || !emailBody.trim()) {
      showToast('err', 'Subject and message body are required.');
      return;
    }
    setEmailSending(true);
    try {
      const headers = await authHeaders(true);
      const res = await siteFetch(`/api/admin/jobs/applications/${selectedApp.id}/email`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          templateKey: emailTpl,
          subject: emailSubject,
          bodyText: emailBody,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Failed to log template.');
      showToast('ok', 'Template logged in history (no email was sent automatically).');
      if (payload.emailRecord) {
        setSelectedApp((prev) =>
          prev ? { ...prev, emails: [payload.emailRecord, ...(prev.emails ?? [])] } : null
        );
      }
      await loadOverview();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not log template.');
    } finally {
      setEmailSending(false);
    }
  };

  const handleDownloadResume = async (app: JobApplicationDto) => {
    try {
      const headers = await authHeaders(false);
      const res = await siteFetch(`/api/admin/jobs/applications/${app.id}/resume`, { headers });
      if (!res.ok) throw new Error('Could not download resume.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = app.resumeFilename || 'resume.pdf';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Resume download failed.');
    }
  };

  const handleDownloadImage = async (app: JobApplicationDto) => {
    try {
      const headers = await authHeaders(false);
      const res = await siteFetch(`/api/admin/jobs/applications/${app.id}/image?download=1`, {
        headers,
      });
      if (!res.ok) throw new Error('Could not download applicant image.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = app.imageFilename || 'applicant-photo.jpg';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Image download failed.');
    }
  };

  const handleExportCsv = async () => {
    try {
      const headers = await authHeaders(false);
      const query = appJobFilter !== 'all' ? `?jobId=${encodeURIComponent(appJobFilter)}` : '';
      const res = await siteFetch(`/api/admin/jobs/applications/export.csv${query}`, { headers });
      if (!res.ok) throw new Error('CSV export failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'qubrix-job-applications.csv';
      a.click();
      URL.revokeObjectURL(url);
      showToast('ok', 'Exported applications CSV.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not export CSV.');
    }
  };

  const handleDeleteApplication = async (id: number) => {
    try {
      const headers = await authHeaders(false);
      const res = await siteFetch(`/api/admin/jobs/applications/${id}`, {
        method: 'DELETE',
        headers,
      });
      if (!res.ok) throw new Error('Could not delete application.');
      setSelectedApp(null);
      setConfirmDeleteAppId(null);
      showToast('ok', 'Application deleted.');
      await loadOverview();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const openQaEditor = (q: JobQuestionDto) => {
    setEditingQaId(q.id);
    setQaAnswerDraft(q.answerText || '');
    setQaPublicDraft(q.answerText ? q.isPublic : true);
    setQaStatusDraft(q.status === 'hidden' ? 'hidden' : 'answered');
  };

  const handleSaveQa = async (q: JobQuestionDto) => {
    setQaSaving(true);
    try {
      const headers = await authHeaders(true);
      const res = await siteFetch(`/api/admin/jobs/qa/${q.id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          answerText: qaAnswerDraft,
          isPublic: qaPublicDraft,
          status: qaStatusDraft,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Failed to save answer.');
      setEditingQaId(null);
      showToast('ok', 'Q&A saved (no automatic email was sent).');
      await loadOverview();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not save Q&A.');
    } finally {
      setQaSaving(false);
    }
  };

  const handleDeleteQa = async (id: number) => {
    try {
      const headers = await authHeaders(false);
      const res = await siteFetch(`/api/admin/jobs/qa/${id}`, { method: 'DELETE', headers });
      if (!res.ok) throw new Error('Delete failed.');
      showToast('ok', 'Question deleted.');
      await loadOverview();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not delete question.');
    }
  };

  const filteredApps = useMemo(() => {
    if (!data) return [];
    const q = appSearch.trim().toLowerCase();
    return data.applications.filter((a) => {
      if (appJobFilter !== 'all' && String(a.jobId) !== appJobFilter) return false;
      if (appStageFilter !== 'all' && a.stage !== appStageFilter) return false;
      if (!q) return true;
      return (
        a.fullName.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.jobTitle.toLowerCase().includes(q) ||
        a.referenceCode.toLowerCase().includes(q)
      );
    });
  }, [data, appSearch, appJobFilter, appStageFilter]);

  const filteredQuestions = useMemo(() => {
    if (!data) return [];
    return data.questions.filter((q) => {
      if (qaFilter === 'all') return true;
      return q.status === qaFilter;
    });
  }, [data, qaFilter]);

  const selectedAppJob = useMemo(() => {
    if (!data || !selectedApp) return null;
    return data.jobs.find((j) => j.id === selectedApp.jobId) ?? null;
  }, [data, selectedApp]);

  const publicCareersUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?page=careers` : '/?page=careers';

  return (
    <div className="space-y-6">
      {/* Header & Toast */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
            <Briefcase className="w-5 h-5 text-cyan-400" />
            Careers, Job Portal &amp; Applicant Tracking
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Create open roles with custom application forms, review applicants, prepare manual email
            templates, and answer public Careers Q&amp;A.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(publicCareersUrl).catch(() => {});
              showToast('ok', 'Copied public Careers page URL.');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-[#080C14] text-xs text-slate-200 hover:border-cyan-500/40"
          >
            <Copy className="w-3.5 h-3.5 text-cyan-400" />
            Copy Portal Link
          </button>
          <a
            href="/?page=careers"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-[#080C14] text-xs text-slate-200 hover:border-sky-500/40"
          >
            <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
            View Public Portal
          </a>
          <button
            type="button"
            onClick={loadOverview}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-[#080C14] text-xs text-slate-200 hover:border-white/25"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={openNewJobModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold hover:bg-emerald-400"
          >
            <Plus className="w-3.5 h-3.5" />
            Post Open Role
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs flex items-center gap-2 ${
            toast.kind === 'ok'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
          }`}
        >
          {toast.kind === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Open Roles', value: data?.stats.openJobs ?? 0, tone: 'text-emerald-300' },
          { label: 'Total Applicants', value: data?.stats.totalApplications ?? 0, tone: 'text-sky-300' },
          { label: 'New / Unreviewed', value: data?.stats.newApplications ?? 0, tone: 'text-cyan-300' },
          { label: 'Shortlisted', value: data?.stats.shortlistedApplications ?? 0, tone: 'text-indigo-300' },
          { label: 'Interviews', value: data?.stats.interviewApplications ?? 0, tone: 'text-amber-300' },
          { label: 'Open Q&A', value: data?.stats.openQuestions ?? 0, tone: 'text-rose-300' },
        ].map((k) => (
          <div key={k.label} className="p-3.5 rounded-xl qb-panel border border-white/[0.07]">
            <div className={`text-xl font-mono font-bold tabular-nums ${k.tone}`}>{k.value}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">{k.label}</div>
          </div>
        ))}
      </div>

      {/* Manual-Only Email Safety Notice */}
      <div className="px-4 py-2.5 rounded-xl border border-cyan-500/25 bg-cyan-500/[0.06] flex flex-wrap items-center gap-2 text-xs text-cyan-200/90">
        <Mail className="w-4 h-4 shrink-0 text-cyan-300" />
        <span>
          <strong>Manual email mode:</strong> Automatic sending is disabled in Careers. Templates
          only generate copyable drafts and email links so you send every message manually for
          safety.
        </span>
      </div>

      {/* Inner Navigation */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.08] pb-2">
        {(
          [
            {
              id: 'applications',
              label: `Applications (${data?.stats.totalApplications ?? 0})`,
              icon: Users,
            },
            {
              id: 'roles',
              label: `Open Roles & Forms (${data?.stats.totalJobs ?? 0})`,
              icon: Briefcase,
            },
            {
              id: 'qa',
              label: `Q&A Desk (${data?.stats.openQuestions ?? 0} open)`,
              icon: HelpCircle,
            },
            { id: 'templates', label: 'Email Templates (Manual)', icon: Mail },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setInnerTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                innerTab === t.id
                  ? 'bg-[#141E30] text-cyan-300 border border-cyan-500/35'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ==================== APPLICATIONS TAB ==================== */}
      {innerTab === 'applications' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative min-w-[220px] flex-1 max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={appSearch}
                  onChange={(e) => setAppSearch(e.target.value)}
                  placeholder="Search name, email, role, QB-JOB..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#080C14] border border-white/10 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </div>
              <select
                value={appJobFilter}
                onChange={(e) => setAppJobFilter(e.target.value)}
                aria-label="Filter applications by role"
                className="px-3 py-2 rounded-lg bg-[#080C14] border border-white/10 text-xs text-slate-100"
              >
                <option value="all">All Roles</option>
                {data?.jobs.map((j) => (
                  <option key={j.id} value={String(j.id)}>
                    {j.title} ({j.applicantCount})
                  </option>
                ))}
              </select>
              <select
                value={appStageFilter}
                onChange={(e) => setAppStageFilter(e.target.value)}
                aria-label="Filter applications by stage"
                className="px-3 py-2 rounded-lg bg-[#080C14] border border-white/10 text-xs text-slate-100"
              >
                <option value="all">All Stages</option>
                {(Object.keys(JOB_STAGE_META) as JobApplicationStage[]).map((st) => (
                  <option key={st} value={st}>
                    {JOB_STAGE_META[st].label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/10 bg-[#080C14] text-xs text-slate-200 hover:border-emerald-500/40"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              Export CSV
            </button>
          </div>

          <div className="rounded-xl qb-panel overflow-x-auto">
            {loading && !data ? (
              <div className="p-10 text-center text-xs text-slate-400">
                <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-cyan-400" />
                Loading applications...
              </div>
            ) : filteredApps.length === 0 ? (
              <div className="p-10 text-center space-y-1 text-xs text-slate-400">
                <div className="font-semibold text-slate-200">No applications yet</div>
                <p>
                  Share the public Careers portal link so candidates can view open roles and apply.
                </p>
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/[0.08] bg-[#080C14] text-[11px] font-mono uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Candidate</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Stage</th>
                    <th className="px-4 py-3">Rating</th>
                    <th className="px-4 py-3">Resume</th>
                    <th className="px-4 py-3">Applied</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {filteredApps.map((a) => (
                    <tr key={a.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-100">{a.fullName}</div>
                        <div className="text-[11px] text-slate-400 font-mono">{a.email}</div>
                        <div className="text-[10px] text-slate-300 font-mono">
                          {a.phone || '—'} ·{' '}
                          <span className={a.whatsappAvailable === 'yes' ? 'text-emerald-400' : 'text-amber-300'}>
                            WA: {a.whatsappAvailable === 'yes' ? 'Yes' : 'No'}
                          </span>
                        </div>
                        <div className="text-[10px] text-cyan-400 font-mono">{a.referenceCode}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-200">{a.jobTitle}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            JOB_STAGE_META[a.stage].colorClass
                          }`}
                        >
                          {JOB_STAGE_META[a.stage].label}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-amber-300">
                        {a.rating ? '★'.repeat(a.rating) : '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-300">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {a.hasUploadedImage && (
                            <span className="inline-flex items-center gap-1 text-cyan-300 text-[11px]">
                              <ImageIcon className="w-3 h-3" /> Photo
                            </span>
                          )}
                          {a.hasUploadedResume ? (
                            <span className="inline-flex items-center gap-1 text-emerald-300">
                              <FileText className="w-3 h-3" /> File
                            </span>
                          ) : a.resumeUrl ? (
                            <span className="text-sky-300">Link</span>
                          ) : !a.hasUploadedImage ? (
                            '—'
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-400 font-mono whitespace-nowrap">
                        {new Date(a.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openApplicationDrawer(a)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-sky-500/15 border border-sky-500/35 text-sky-200 hover:bg-sky-500/25 text-[11px] font-semibold"
                        >
                          <Eye className="w-3 h-3" />
                          Review / Mail
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* ==================== OPEN ROLES & FORMS TAB ==================== */}
      {innerTab === 'roles' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {data?.jobs.map((job) => (
            <div
              key={job.id}
              className="p-5 rounded-xl qb-panel border border-white/[0.08] flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono text-sky-400">
                      {job.department} · {WORK_MODE_LABELS[job.workMode]} ·{' '}
                      {EMPLOYMENT_TYPE_LABELS[job.employmentType]}
                    </div>
                    <h3 className="text-base font-semibold text-slate-100 mt-0.5">{job.title}</h3>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono uppercase border ${
                      job.status === 'open'
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : job.status === 'paused'
                          ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                          : 'border-slate-500/40 bg-slate-500/15 text-slate-300'
                    }`}
                  >
                    {job.status}
                  </span>
                </div>
                <p className="text-xs text-slate-400 line-clamp-2">{job.summary}</p>
                <div className="flex flex-wrap gap-3 text-[11px] font-mono text-slate-300">
                  <span>{job.location}</span>
                  <span>{EXPERIENCE_LEVEL_LABELS[job.experienceLevel]}</span>
                  <span className="text-cyan-300">
                    {job.screeningQuestions.length} form questions
                  </span>
                  {job.applicationFields?.showImage && job.applicationFields?.requireImage && (
                    <span className="text-amber-300">Photo mandatory</span>
                  )}
                  <span className="text-emerald-300">{job.applicantCount} applicants</span>
                </div>
              </div>

              <div className="pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <select
                    value={job.status}
                    onChange={(e) => handleQuickJobStatus(job, e.target.value as JobStatus)}
                    aria-label={`Change status for ${job.title}`}
                    className="px-2 py-1 rounded bg-[#080C14] border border-white/10 text-[11px] text-slate-200"
                  >
                    <option value="open">Open</option>
                    <option value="paused">Paused</option>
                    <option value="draft">Draft</option>
                    <option value="closed">Closed</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => openEditJobModal(job)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/10 bg-[#080C14] text-[11px] text-slate-200 hover:border-sky-400"
                  >
                    <Pencil className="w-3 h-3" /> Edit Role &amp; Form
                  </button>
                </div>
                {confirmDeleteJobId === job.id ? (
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => handleDeleteJob(job.id)}
                      className="px-2 py-1 rounded bg-rose-600 text-white font-semibold"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteJobId(null)}
                      className="px-2 py-1 rounded border border-white/10 text-slate-300"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteJobId(job.id)}
                    className="p-1.5 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                    title="Delete role"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ==================== Q&A DESK TAB ==================== */}
      {innerTab === 'qa' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(['all', 'open', 'answered', 'hidden'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setQaFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize border ${
                  qaFilter === st
                    ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                    : 'border-white/10 text-slate-400 hover:text-slate-100'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {filteredQuestions.map((q) => {
              const editing = editingQaId === q.id;
              return (
                <div key={q.id} className="p-5 rounded-xl qb-panel border border-white/[0.08] space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                        <span
                          className={`px-2 py-0.5 rounded uppercase ${
                            q.status === 'open'
                              ? 'bg-amber-500/15 text-amber-300'
                              : q.status === 'answered'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-slate-500/20 text-slate-300'
                          }`}
                        >
                          {q.status}
                        </span>
                        <span className="text-sky-400">{q.jobTitle || 'General Careers'}</span>
                        {q.isPublic && <span className="text-emerald-400">· Public FAQ</span>}
                      </div>
                      <div className="text-sm font-semibold text-slate-100">{q.questionText}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        Asked by {q.askerName}
                        {q.askerEmail ? ` (${q.askerEmail})` : ''} ·{' '}
                        {new Date(q.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => (editing ? setEditingQaId(null) : openQaEditor(q))}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/10 bg-[#080C14] text-[11px] text-slate-200 hover:border-cyan-400"
                      >
                        <MessageSquare className="w-3 h-3" />
                        {editing ? 'Cancel' : q.answerText ? 'Edit Answer' : 'Reply / Answer'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteQa(q.id)}
                        className="p-1.5 rounded text-slate-400 hover:text-rose-400"
                        title="Delete question"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {!editing && q.answerText && (
                    <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.06] text-xs text-slate-300 whitespace-pre-line">
                      {q.answerText}
                    </div>
                  )}

                  {editing && (
                    <div className="p-4 rounded-xl bg-[#080C14] border border-cyan-500/30 space-y-3">
                      <textarea
                        rows={4}
                        value={qaAnswerDraft}
                        onChange={(e) => setQaAnswerDraft(e.target.value)}
                        placeholder="Write your official reply..."
                        className="w-full px-3 py-2 rounded-lg bg-[#0C121E] border border-white/10 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                      />
                      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={qaPublicDraft}
                            onChange={(e) => setQaPublicDraft(e.target.checked)}
                          />
                          Publish on public Careers Q&amp;A
                        </label>
                        <select
                          value={qaStatusDraft}
                          onChange={(e) =>
                            setQaStatusDraft(e.target.value as 'open' | 'answered' | 'hidden')
                          }
                          className="px-2 py-1 rounded bg-[#0C121E] border border-white/10 text-xs"
                        >
                          <option value="answered">Answered</option>
                          <option value="open">Keep Open</option>
                          <option value="hidden">Hidden</option>
                        </select>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={qaSaving}
                          onClick={() => handleSaveQa(q)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold disabled:opacity-60"
                        >
                          {qaSaving ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          Save Reply
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            copyText(
                              `Subject: Re: Your question about ${q.jobTitle || 'Qubrix Careers'}\n\nHi ${q.askerName},\n\nQuestion: ${q.questionText}\n\nAnswer:\n${qaAnswerDraft.trim() || '[Write your reply above]'}\n\n— Zorted Labs Talent Team`,
                              'reply draft'
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/10 bg-[#0C121E] text-xs text-slate-200 hover:border-cyan-400"
                        >
                          <Copy className="w-3.5 h-3.5 text-cyan-400" />
                          Copy Reply Draft
                        </button>
                        {q.askerEmail && (
                          <a
                            href={buildMailtoHref(
                              q.askerEmail,
                              `Re: Your question about ${q.jobTitle || 'Qubrix Careers'}`,
                              `Hi ${q.askerName},\n\nQuestion: ${q.questionText}\n\nAnswer:\n${qaAnswerDraft.trim()}\n\n— Zorted Labs Talent Team`
                            )}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-cyan-500/35 bg-cyan-500/10 text-xs text-cyan-200 hover:bg-cyan-500/20"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Open in Email App
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {filteredQuestions.length === 0 && (
              <div className="p-8 rounded-xl qb-panel text-center text-xs text-slate-400">
                No questions in this view.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== EMAIL TEMPLATES TAB ==================== */}
      {innerTab === 'templates' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(
            Object.entries(JOB_EMAIL_TEMPLATES) as Array<
              [
                Exclude<JobEmailTemplateKey, 'question_reply'>,
                { label: string; subject: string; bodyText: string },
              ]
            >
          ).map(([key, tpl]) => (
            <div key={key} className="p-5 rounded-xl qb-panel border border-white/[0.08] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-cyan-300">{tpl.label}</div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyText(tpl.subject, 'template subject')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/10 bg-[#080C14] text-[11px] text-slate-300 hover:border-cyan-400"
                  >
                    <Copy className="w-3 h-3 text-cyan-400" />
                    Subject
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(`Subject: ${tpl.subject}\n\n${tpl.bodyText}`, `${tpl.label} template`)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-cyan-500/35 bg-cyan-500/10 text-[11px] text-cyan-200 hover:bg-cyan-500/20"
                  >
                    <Copy className="w-3 h-3" />
                    Copy Template
                  </button>
                </div>
              </div>
              <div className="text-xs font-mono text-slate-200">{tpl.subject}</div>
              <pre className="text-[11px] text-slate-400 whitespace-pre-wrap font-sans bg-[#080C14] p-3 rounded-lg border border-white/[0.06]">
                {tpl.bodyText}
              </pre>
            </div>
          ))}
        </div>
      )}

      {/* ==================== CREATE / EDIT ROLE + FORM BUILDER MODAL ==================== */}
      {jobModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-sm"
          onClick={() => setJobModalOpen(false)}
        >
          <form
            onSubmit={handleSaveJob}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[92vh] rounded-2xl border border-white/10 bg-[#0B1018] shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-100">
                {jobForm.id ? 'Edit Role & Application Form' : 'Post New Open Role'}
              </h3>
              <button
                type="button"
                onClick={() => setJobModalOpen(false)}
                className="p-1.5 rounded border border-white/10 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 flex-1 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                <label className="sm:col-span-2 space-y-1">
                  <span className="text-slate-400">Role Title *</span>
                  <input
                    type="text"
                    required
                    value={jobForm.title}
                    onChange={(e) => setJobForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g., Senior Quantitative Developer"
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/10 text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Department</span>
                  <input
                    type="text"
                    value={jobForm.department}
                    onChange={(e) => setJobForm((p) => ({ ...p, department: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/10 text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Location</span>
                  <input
                    type="text"
                    value={jobForm.location}
                    onChange={(e) => setJobForm((p) => ({ ...p, location: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/10 text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Work Mode</span>
                  <select
                    value={jobForm.workMode}
                    onChange={(e) =>
                      setJobForm((p) => ({ ...p, workMode: e.target.value as JobWorkMode }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/10 text-slate-100"
                  >
                    <option value="remote">Remote</option>
                    <option value="hybrid">Hybrid</option>
                    <option value="onsite">On-Site</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Employment Type</span>
                  <select
                    value={jobForm.employmentType}
                    onChange={(e) =>
                      setJobForm((p) => ({
                        ...p,
                        employmentType: e.target.value as JobEmploymentType,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/10 text-slate-100"
                  >
                    <option value="full_time">Full-Time</option>
                    <option value="part_time">Part-Time</option>
                    <option value="contract">Contract</option>
                    <option value="internship">Internship</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Experience Level</span>
                  <select
                    value={jobForm.experienceLevel}
                    onChange={(e) =>
                      setJobForm((p) => ({
                        ...p,
                        experienceLevel: e.target.value as JobExperienceLevel,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/10 text-slate-100"
                  >
                    <option value="entry">Entry Level</option>
                    <option value="mid">Mid Level</option>
                    <option value="senior">Senior</option>
                    <option value="lead">Lead / Principal</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Compensation Range</span>
                  <input
                    type="text"
                    value={jobForm.compensationRange}
                    onChange={(e) =>
                      setJobForm((p) => ({ ...p, compensationRange: e.target.value }))
                    }
                    placeholder="$100k – $150k / yr + Equity"
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/10 text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Status</span>
                  <select
                    value={jobForm.status}
                    onChange={(e) =>
                      setJobForm((p) => ({ ...p, status: e.target.value as JobStatus }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/10 text-slate-100"
                  >
                    <option value="open">Open (Published)</option>
                    <option value="draft">Draft</option>
                    <option value="paused">Paused</option>
                    <option value="closed">Closed</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Openings / Headcount</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={jobForm.headcount}
                    onChange={(e) =>
                      setJobForm((p) => ({ ...p, headcount: Number(e.target.value) || 1 }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/10 text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Deadline (Optional)</span>
                  <input
                    type="text"
                    value={jobForm.applicationDeadline}
                    onChange={(e) =>
                      setJobForm((p) => ({ ...p, applicationDeadline: e.target.value }))
                    }
                    placeholder="e.g., 2027-01-31"
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/10 text-slate-100"
                  />
                </label>
                <label className="flex items-center gap-2 pt-5 cursor-pointer text-slate-200">
                  <input
                    type="checkbox"
                    checked={jobForm.featured}
                    onChange={(e) => setJobForm((p) => ({ ...p, featured: e.target.checked }))}
                  />
                  Mark as Priority / Featured role
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-slate-400">Short Summary (shown on job cards)</span>
                <input
                  type="text"
                  value={jobForm.summary}
                  onChange={(e) => setJobForm((p) => ({ ...p, summary: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/10 text-slate-100"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-slate-400">Full Description</span>
                <textarea
                  rows={4}
                  value={jobForm.description}
                  onChange={(e) => setJobForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/10 text-slate-100"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-slate-400">Responsibilities (one per line)</span>
                  <textarea
                    rows={4}
                    value={jobForm.responsibilitiesText}
                    onChange={(e) =>
                      setJobForm((p) => ({ ...p, responsibilitiesText: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/10 text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Requirements (one per line)</span>
                  <textarea
                    rows={4}
                    value={jobForm.requirementsText}
                    onChange={(e) =>
                      setJobForm((p) => ({ ...p, requirementsText: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/10 text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Benefits (one per line)</span>
                  <textarea
                    rows={4}
                    value={jobForm.benefitsText}
                    onChange={(e) => setJobForm((p) => ({ ...p, benefitsText: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#080C14] border border-white/10 text-slate-100"
                  />
                </label>
              </div>

              {/* Standard Application Form Fields & Mandatory Rules */}
              <div className="p-4 rounded-xl bg-[#080C14] border border-emerald-500/25 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-emerald-300">
                      Required Form Fields &amp; Image Upload Settings
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Control which optional fields candidates must fill out before submitting.
                      Name, Email, Contact No, and WhatsApp Available are always required.
                    </div>
                  </div>
                </div>

                {/* Locked Name, Email, Contact No & WhatsApp Available */}
                <div className="flex flex-wrap gap-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 text-[11px] text-emerald-200 font-medium">
                    <Lock className="w-3 h-3" /> Full Name (Always Required)
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 text-[11px] text-emerald-200 font-medium">
                    <Lock className="w-3 h-3" /> Email Address (Always Required)
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 text-[11px] text-emerald-200 font-medium">
                    <Lock className="w-3 h-3" /> Contact No (Always Required)
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 text-[11px] text-emerald-200 font-medium">
                    <Lock className="w-3 h-3" /> WhatsApp Available (Always Required)
                  </span>
                </div>

                {/* Image Upload Settings */}
                <div className="p-3 rounded-lg bg-[#0E1522] border border-white/[0.07] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-100">
                      <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />
                      Image Upload Field (JPG, PNG, WebP · max 2 MB)
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-[11px]">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-200">
                        <input
                          type="checkbox"
                          checked={jobForm.applicationFields.showImage}
                          onChange={(e) => {
                            const showImage = e.target.checked;
                            setJobForm((p) => ({
                              ...p,
                              applicationFields: {
                                ...p.applicationFields,
                                showImage,
                                requireImage: showImage ? p.applicationFields.requireImage : false,
                              },
                            }));
                          }}
                        />
                        Show on form
                      </label>
                      <label
                        className={`inline-flex items-center gap-1.5 ${
                          jobForm.applicationFields.showImage
                            ? 'cursor-pointer text-amber-200'
                            : 'opacity-40 cursor-not-allowed text-slate-400'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={!jobForm.applicationFields.showImage}
                          checked={jobForm.applicationFields.requireImage}
                          onChange={(e) =>
                            setJobForm((p) => ({
                              ...p,
                              applicationFields: {
                                ...p.applicationFields,
                                requireImage: e.target.checked,
                              },
                            }))
                          }
                        />
                        Mandatory / Required
                      </label>
                    </div>
                  </div>
                  {jobForm.applicationFields.showImage && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-400">Image Field Label</span>
                        <input
                          type="text"
                          value={jobForm.applicationFields.imageLabel}
                          onChange={(e) =>
                            setJobForm((p) => ({
                              ...p,
                              applicationFields: {
                                ...p.applicationFields,
                                imageLabel: e.target.value,
                              },
                            }))
                          }
                          placeholder="e.g., Profile / Applicant Photo"
                          className="w-full px-2.5 py-1.5 rounded bg-[#080C14] border border-white/10 text-slate-100"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-400">Helper Instruction</span>
                        <input
                          type="text"
                          value={jobForm.applicationFields.imageHelper}
                          onChange={(e) =>
                            setJobForm((p) => ({
                              ...p,
                              applicationFields: {
                                ...p.applicationFields,
                                imageHelper: e.target.value,
                              },
                            }))
                          }
                          placeholder="Upload a clear portrait or photo..."
                          className="w-full px-2.5 py-1.5 rounded bg-[#080C14] border border-white/10 text-slate-100"
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* Standard Field Mandatory Toggles */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                  {(
                    [
                      ['requireResume', 'Resume / CV'],
                      ['requireLocation', 'Location'],
                      ['requireLinkedin', 'LinkedIn URL'],
                      ['requireGithub', 'GitHub URL'],
                      ['requirePortfolio', 'Portfolio URL'],
                      ['requireYearsExperience', 'Experience'],
                      ['requireExpectedCompensation', 'Expected Comp'],
                      ['requireNoticePeriod', 'Availability'],
                      ['requireCoverLetter', 'Cover Letter'],
                    ] as Array<[keyof JobApplicationFieldsConfig, string]>
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                        jobForm.applicationFields[key]
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-100'
                          : 'border-white/[0.08] bg-[#0E1522] text-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(jobForm.applicationFields[key])}
                        onChange={(e) =>
                          setJobForm((p) => ({
                            ...p,
                            applicationFields: {
                              ...p.applicationFields,
                              [key]: e.target.checked,
                            },
                          }))
                        }
                      />
                      <span className="truncate">{label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Screening Form Builder */}
              <div className="p-4 rounded-xl bg-[#080C14] border border-cyan-500/25 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-cyan-300">
                      Custom Application Form &amp; Screening Questions
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Add role-specific questions candidates must answer when applying.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={addScreeningQuestion}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold"
                  >
                    <Plus className="w-3 h-3" /> Add Question
                  </button>
                </div>

                {jobForm.screeningQuestions.length === 0 ? (
                  <div className="text-[11px] text-slate-400 py-2">
                    No custom questions added yet. Applicants will still fill out standard contact,
                    resume, and cover letter fields.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {jobForm.screeningQuestions.map((q, idx) => (
                      <div
                        key={q.id}
                        className="p-3 rounded-lg bg-[#0E1522] border border-white/[0.07] space-y-2"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={q.label}
                            onChange={(e) =>
                              updateScreeningQuestion(idx, { label: e.target.value })
                            }
                            placeholder={`Question ${idx + 1} prompt...`}
                            className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded bg-[#080C14] border border-white/10 text-slate-100"
                          />
                          <select
                            value={q.type}
                            onChange={(e) =>
                              updateScreeningQuestion(idx, {
                                type: e.target.value as JobQuestionType,
                              })
                            }
                            className="px-2 py-1.5 rounded bg-[#080C14] border border-white/10 text-slate-200"
                          >
                            <option value="short_text">Short Text</option>
                            <option value="long_text">Long Paragraph</option>
                            <option value="yes_no">Yes / No</option>
                            <option value="select">Dropdown Select</option>
                            <option value="number">Number</option>
                            <option value="url">URL Link</option>
                          </select>
                          <label className="inline-flex items-center gap-1 text-[11px] text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={q.required}
                              onChange={(e) =>
                                updateScreeningQuestion(idx, { required: e.target.checked })
                              }
                            />
                            Required
                          </label>
                          <button
                            type="button"
                            onClick={() => removeScreeningQuestion(idx)}
                            className="p-1 text-slate-400 hover:text-rose-400"
                            title="Remove question"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        {q.type === 'select' && (
                          <input
                            type="text"
                            value={(q.options || []).join(', ')}
                            onChange={(e) =>
                              updateScreeningQuestion(idx, {
                                options: e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              })
                            }
                            placeholder="Comma-separated options, e.g., Option A, Option B, Option C"
                            className="w-full px-2.5 py-1.5 rounded bg-[#080C14] border border-white/10 text-[11px] text-slate-200"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-white/[0.08] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setJobModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-white/10 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={jobSaving}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold disabled:opacity-60"
              >
                {jobSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                {jobForm.id ? 'Save Role Changes' : 'Publish Role'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== APPLICATION REVIEW & EMAIL DRAWER ==================== */}
      {selectedApp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-sm"
          onClick={() => setSelectedApp(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl max-h-[92vh] rounded-2xl border border-white/10 bg-[#0B1018] shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-white/[0.08] flex items-start justify-between gap-4 bg-[#0E1522]">
              <div className="flex items-start gap-3.5">
                {selectedApp.hasUploadedImage && (
                  <div className="w-14 h-14 rounded-xl overflow-hidden border border-cyan-500/35 bg-[#080C14] shrink-0 flex items-center justify-center">
                    {selectedAppImageLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                    ) : selectedAppImageUrl ? (
                      <img
                        src={selectedAppImageUrl}
                        alt={selectedApp.fullName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-slate-500" />
                    )}
                  </div>
                )}
                <div>
                  <div className="text-[11px] font-mono text-cyan-400">
                    {selectedApp.referenceCode} · {selectedApp.jobTitle}
                  </div>
                  <h3 className="text-lg font-semibold text-slate-100">{selectedApp.fullName}</h3>
                  <div className="text-xs text-slate-400 font-mono">
                    {selectedApp.email}
                    {selectedApp.phone ? ` · ${selectedApp.phone}` : ''}
                    {` · WhatsApp: ${selectedApp.whatsappAvailable === 'yes' ? 'Yes' : 'No'}`}
                    {selectedApp.location ? ` · ${selectedApp.location}` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedApp(null)}
                className="p-1.5 rounded border border-white/10 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1 text-xs">
              {/* Left column: Application Details, Links, Answers */}
              <div className="lg:col-span-7 space-y-5">
                {selectedApp.hasUploadedImage && (
                  <div className="p-3.5 rounded-xl bg-[#080C14] border border-cyan-500/25 flex flex-wrap items-center gap-4">
                    <div className="w-24 h-24 rounded-lg overflow-hidden border border-white/10 bg-[#0C121E] shrink-0 flex items-center justify-center">
                      {selectedAppImageLoading ? (
                        <Loader2 className="w-5 h-5 animate-spin text-cyan-400" />
                      ) : selectedAppImageUrl ? (
                        <img
                          src={selectedAppImageUrl}
                          alt={selectedApp.fullName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-6 h-6 text-slate-500" />
                      )}
                    </div>
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-300">
                        Uploaded Applicant Image
                      </div>
                      <div className="text-slate-200 font-mono truncate">
                        {selectedApp.imageFilename || 'applicant-photo.jpg'}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadImage(selectedApp)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download Image
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {selectedApp.hasUploadedResume && (
                    <button
                      type="button"
                      onClick={() => handleDownloadResume(selectedApp)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download {selectedApp.resumeFilename || 'Resume'}
                    </button>
                  )}
                  {selectedApp.resumeUrl && (
                    <a
                      href={selectedApp.resumeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-[#080C14] text-sky-300"
                    >
                      Resume Link <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {selectedApp.linkedinUrl && (
                    <a
                      href={selectedApp.linkedinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-[#080C14] text-slate-200"
                    >
                      LinkedIn <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {selectedApp.githubUrl && (
                    <a
                      href={selectedApp.githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-[#080C14] text-slate-200"
                    >
                      GitHub <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {selectedApp.portfolioUrl && (
                    <a
                      href={selectedApp.portfolioUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-[#080C14] text-slate-200"
                    >
                      Portfolio <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.06]">
                    <div className="text-[10px] text-slate-400">Experience</div>
                    <div className="text-slate-100 font-medium mt-0.5">
                      {selectedApp.yearsExperience || '—'}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.06]">
                    <div className="text-[10px] text-slate-400">Expected Comp</div>
                    <div className="text-slate-100 font-medium mt-0.5">
                      {selectedApp.expectedCompensation || '—'}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.06]">
                    <div className="text-[10px] text-slate-400">Availability</div>
                    <div className="text-slate-100 font-medium mt-0.5">
                      {selectedApp.noticePeriod || '—'}
                    </div>
                  </div>
                </div>

                {/* Screening Answers */}
                {Object.keys(selectedApp.answers).length > 0 && (
                  <div className="space-y-2.5">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-300">
                      Screening Form Answers
                    </div>
                    {Object.entries(selectedApp.answers).map(([qId, ans]) => {
                      const qDef = selectedAppJob?.screeningQuestions.find((q) => q.id === qId);
                      return (
                        <div
                          key={qId}
                          className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.07] space-y-1"
                        >
                          <div className="font-semibold text-slate-200">{qDef?.label || qId}</div>
                          <div className="text-slate-300 whitespace-pre-line">{ans}</div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {selectedApp.coverLetter && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                      Cover Letter
                    </div>
                    <div className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.07] text-slate-300 whitespace-pre-line leading-relaxed">
                      {selectedApp.coverLetter}
                    </div>
                  </div>
                )}

                {/* Logged Email Template History */}
                <div className="space-y-2">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    Manual Email History ({selectedApp.emails?.length ?? 0})
                  </div>
                  {(selectedApp.emails?.length ?? 0) === 0 ? (
                    <div className="text-slate-500">No email templates logged yet.</div>
                  ) : (
                    <div className="space-y-2">
                      {selectedApp.emails!.map((em) => (
                        <div
                          key={em.id}
                          className="p-3 rounded-lg bg-[#080C14] border border-white/[0.07] space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-100">{em.subject}</span>
                            <span
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                                em.deliveryStatus === 'manual_template'
                                  ? 'bg-cyan-500/15 text-cyan-300'
                                  : em.deliveryStatus === 'sent'
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : em.deliveryStatus === 'logged_smtp_disabled'
                                      ? 'bg-amber-500/15 text-amber-300'
                                      : 'bg-rose-500/15 text-rose-300'
                              }`}
                            >
                              {em.deliveryStatus === 'manual_template'
                                ? 'manual template'
                                : em.deliveryStatus}
                            </span>
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            {new Date(em.createdAt).toLocaleString()} · by {em.sentByEmail}
                          </div>
                          {em.errorMessage && (
                            <div className="text-[10px] text-amber-300">{em.errorMessage}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Right column: Review Controls & Email Composer */}
              <div className="lg:col-span-5 space-y-5">
                <div className="p-4 rounded-xl bg-[#080C14] border border-white/[0.08] space-y-3">
                  <div className="font-semibold text-slate-100">Review &amp; Stage Decision</div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">Pipeline Stage</span>
                      <select
                        value={reviewStage}
                        onChange={(e) => setReviewStage(e.target.value as JobApplicationStage)}
                        className="w-full px-2.5 py-1.5 rounded bg-[#0C121E] border border-white/10 text-slate-100"
                      >
                        {(Object.keys(JOB_STAGE_META) as JobApplicationStage[]).map((st) => (
                          <option key={st} value={st}>
                            {JOB_STAGE_META[st].label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="space-y-1">
                      <span className="text-[11px] text-slate-400 block">Candidate Rating</span>
                      <div className="flex items-center gap-1 pt-1">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setReviewRating(reviewRating === n ? null : n)}
                            className={`p-0.5 ${
                              reviewRating && n <= reviewRating
                                ? 'text-amber-400'
                                : 'text-slate-600 hover:text-amber-300'
                            }`}
                          >
                            <Star className="w-4 h-4 fill-current" />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Calendar className="w-3 h-3" /> Interview Date/Time (visible to candidate)
                    </span>
                    <input
                      type="text"
                      value={reviewInterviewAt}
                      onChange={(e) => setReviewInterviewAt(e.target.value)}
                      placeholder="e.g., Dec 24, 2026 · 15:00 UTC"
                      className="w-full px-2.5 py-1.5 rounded bg-[#0C121E] border border-white/10 text-slate-100"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Interview Meeting Link</span>
                    <input
                      type="url"
                      value={reviewInterviewLink}
                      onChange={(e) => setReviewInterviewLink(e.target.value)}
                      placeholder="https://meet.google.com/..."
                      className="w-full px-2.5 py-1.5 rounded bg-[#0C121E] border border-white/10 text-slate-100"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Internal Admin Notes (private)</span>
                    <textarea
                      rows={3}
                      value={reviewNotes}
                      onChange={(e) => setReviewNotes(e.target.value)}
                      placeholder="Strengths, technical feedback, next steps..."
                      className="w-full px-2.5 py-1.5 rounded bg-[#0C121E] border border-white/10 text-slate-100"
                    />
                  </label>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={reviewSaving}
                      onClick={handleSaveReview}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-500 text-slate-950 font-bold disabled:opacity-60"
                    >
                      {reviewSaving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      Save Review
                    </button>
                    {confirmDeleteAppId === selectedApp.id ? (
                      <button
                        type="button"
                        onClick={() => handleDeleteApplication(selectedApp.id)}
                        className="px-3 py-1.5 rounded bg-rose-600 text-white font-semibold"
                      >
                        Confirm Delete
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAppId(selectedApp.id)}
                        className="text-[11px] text-slate-400 hover:text-rose-400 inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" /> Delete
                      </button>
                    )}
                  </div>
                </div>

                {/* Manual Email Template Composer */}
                <div className="p-4 rounded-xl bg-[#080C14] border border-cyan-500/25 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-cyan-300 flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5" />
                      Manual Email Template
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded border border-cyan-500/30 bg-cyan-500/10 text-cyan-200">
                      Manual Only · Never Auto-Sends
                    </span>
                  </div>
                  <select
                    value={emailTpl}
                    onChange={(e) =>
                      applyEmailTemplate(
                        e.target.value as Exclude<JobEmailTemplateKey, 'question_reply'>,
                        selectedApp
                      )
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-[#0C121E] border border-white/10 text-slate-100"
                  >
                    {(
                      Object.entries(JOB_EMAIL_TEMPLATES) as Array<
                        [
                          Exclude<JobEmailTemplateKey, 'question_reply'>,
                          { label: string },
                        ]
                      >
                    ).map(([k, v]) => (
                      <option key={k} value={k}>
                        Template: {v.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    placeholder="Email subject..."
                    className="w-full px-2.5 py-1.5 rounded bg-[#0C121E] border border-white/10 text-slate-100"
                  />
                  <textarea
                    rows={6}
                    value={emailBody}
                    onChange={(e) => setEmailBody(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded bg-[#0C121E] border border-white/10 text-slate-100"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          `To: ${selectedApp.email}\nSubject: ${emailSubject}\n\n${emailBody}`,
                          'subject & body'
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-cyan-500/35 bg-cyan-500/10 text-cyan-200 font-semibold hover:bg-cyan-500/20"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy Subject &amp; Body
                    </button>
                    <button
                      type="button"
                      onClick={() => copyText(selectedApp.email, 'candidate email')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-white/10 bg-[#0C121E] text-slate-200 font-medium hover:border-white/25"
                    >
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                      Copy Email
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <a
                      href={buildMailtoHref(selectedApp.email, emailSubject, emailBody)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-sky-500 text-slate-950 font-bold hover:bg-sky-400"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open in Email App
                    </a>
                    <button
                      type="button"
                      disabled={emailSending}
                      onClick={handleLogApplicantEmailTemplate}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-200 font-semibold hover:bg-emerald-500/20 disabled:opacity-60"
                    >
                      {emailSending ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      Log Template as Sent
                    </button>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Nothing is sent from this server. Copy the draft or open it in your own email
                    client, then optionally log it in history.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
