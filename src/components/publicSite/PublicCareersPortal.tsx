import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  Loader2,
  MapPin,
  MessageSquare,
  Search,
  Send,
  Sparkles,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import {
  DEFAULT_JOB_APPLICATION_FIELDS,
  EMPLOYMENT_TYPE_LABELS,
  EXPERIENCE_LEVEL_LABELS,
  JOB_STAGE_META,
  JobApplicationStage,
  JobPostingDto,
  JobQuestionDto,
  JobScreeningQuestion,
  WORK_MODE_LABELS,
} from '../../types/jobs.ts';

type CareersViewMode = 'roles' | 'track' | 'qa';

interface StatusLookupResult {
  referenceCode: string;
  jobTitle: string;
  fullName: string;
  stage: JobApplicationStage;
  interviewScheduledAt: string;
  interviewLink: string;
  createdAt: string;
  updatedAt: string;
}

const TIMELINE_STAGES: JobApplicationStage[] = [
  'new',
  'reviewing',
  'shortlisted',
  'interview',
  'offer',
  'hired',
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result);
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export const PublicCareersPortal: React.FC = () => {
  const [viewMode, setViewMode] = useState<CareersViewMode>('roles');
  const [jobs, setJobs] = useState<JobPostingDto[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [questions, setQuestions] = useState<JobQuestionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDept, setSelectedDept] = useState('All');
  const [selectedWorkMode, setSelectedWorkMode] = useState<'all' | 'remote' | 'hybrid' | 'onsite'>('all');

  // Selected Role Drawer
  const [selectedJob, setSelectedJob] = useState<JobPostingDto | null>(null);
  const [drawerTab, setDrawerTab] = useState<'details' | 'apply' | 'qa'>('details');

  // Application Form state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsappAvailable, setWhatsappAvailable] = useState<'' | 'yes' | 'no'>('');
  const [location, setLocation] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [resumeUrl, setResumeUrl] = useState('');
  const [resumeFile, setResumeFile] = useState<{
    filename: string;
    mimeType: string;
    base64: string;
    sizeBytes: number;
  } | null>(null);
  const [imageFile, setImageFile] = useState<{
    filename: string;
    mimeType: string;
    base64: string;
    previewUrl: string;
    sizeBytes: number;
  } | null>(null);
  const [yearsExperience, setYearsExperience] = useState('');
  const [expectedCompensation, setExpectedCompensation] = useState('');
  const [noticePeriod, setNoticePeriod] = useState('');
  const [coverLetter, setCoverLetter] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [applyBusy, setApplyBusy] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [applySuccess, setApplySuccess] = useState<{
    referenceCode: string;
    jobTitle: string;
    email: string;
    emailStatus: string;
  } | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  // Track Application Status
  const [trackRef, setTrackRef] = useState('');
  const [trackEmail, setTrackEmail] = useState('');
  const [trackBusy, setTrackBusy] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackResult, setTrackResult] = useState<StatusLookupResult | null>(null);

  // Q&A state
  const [qaSearch, setQaSearch] = useState('');
  const [qaFilterJobId, setQaFilterJobId] = useState<string>('all');
  const [openQaId, setOpenQaId] = useState<number | null>(null);
  const [askName, setAskName] = useState('');
  const [askEmail, setAskEmail] = useState('');
  const [askJobId, setAskJobId] = useState<string>('');
  const [askText, setAskText] = useState('');
  const [askBusy, setAskBusy] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [askSuccess, setAskSuccess] = useState<string | null>(null);

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await siteFetch('/api/public/jobs');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load open roles.');
      setJobs(Array.isArray(data.jobs) ? data.jobs : []);
      setDepartments(Array.isArray(data.departments) ? data.departments : []);
      setQuestions(Array.isArray(data.questions) ? data.questions : []);
      if (Array.isArray(data.questions) && data.questions.length > 0) {
        setOpenQaId(data.questions[0].id);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load open positions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedJob) setSelectedJob(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedJob]);

  const filteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return jobs.filter((j) => {
      if (selectedDept !== 'All' && j.department !== selectedDept) return false;
      if (selectedWorkMode !== 'all' && j.workMode !== selectedWorkMode) return false;
      if (!q) return true;
      return (
        j.title.toLowerCase().includes(q) ||
        j.department.toLowerCase().includes(q) ||
        j.summary.toLowerCase().includes(q) ||
        j.location.toLowerCase().includes(q)
      );
    });
  }, [jobs, searchQuery, selectedDept, selectedWorkMode]);

  const filteredQuestions = useMemo(() => {
    const q = qaSearch.trim().toLowerCase();
    return questions.filter((item) => {
      if (qaFilterJobId === 'general' && item.jobId !== null) return false;
      if (qaFilterJobId !== 'all' && qaFilterJobId !== 'general' && String(item.jobId) !== qaFilterJobId) {
        return false;
      }
      if (!q) return true;
      return (
        item.questionText.toLowerCase().includes(q) ||
        item.answerText.toLowerCase().includes(q) ||
        (item.jobTitle || '').toLowerCase().includes(q)
      );
    });
  }, [questions, qaSearch, qaFilterJobId]);

  const openRoleDrawer = (job: JobPostingDto, initialTab: 'details' | 'apply' = 'details') => {
    setSelectedJob(job);
    setDrawerTab(initialTab);
    setApplyError(null);
    setApplySuccess(null);
    setAnswers({});
    setCopiedRef(false);
    setImageFile(null);
  };

  const handleResumeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setApplyError(null);
    const allowedExt = /\.(pdf|doc|docx|txt|md)$/i;
    if (!allowedExt.test(file.name)) {
      setApplyError('Please upload a PDF, DOC, DOCX, TXT, or Markdown resume.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setApplyError('Resume file must be 2 MB or smaller (or paste a link instead).');
      return;
    }
    let mimeType = file.type;
    if (!mimeType) {
      if (file.name.toLowerCase().endsWith('.pdf')) mimeType = 'application/pdf';
      else if (file.name.toLowerCase().endsWith('.docx'))
        mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      else if (file.name.toLowerCase().endsWith('.doc')) mimeType = 'application/msword';
      else mimeType = 'text/plain';
    }
    try {
      const base64 = await fileToBase64(file);
      setResumeFile({
        filename: file.name,
        mimeType,
        base64,
        sizeBytes: file.size,
      });
    } catch {
      setApplyError('Could not read the selected file.');
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setApplyError(null);
    const allowedExt = /\.(jpg|jpeg|png|webp)$/i;
    const allowedMime = ['image/jpeg', 'image/png', 'image/webp'];
    let mimeType = (file.type || '').toLowerCase();
    if (!mimeType) {
      if (/\.png$/i.test(file.name)) mimeType = 'image/png';
      else if (/\.webp$/i.test(file.name)) mimeType = 'image/webp';
      else if (/\.jpe?g$/i.test(file.name)) mimeType = 'image/jpeg';
    }
    if (!allowedExt.test(file.name) || !allowedMime.includes(mimeType)) {
      setApplyError('Please upload a JPG, PNG, or WebP image file.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setApplyError('Image file must be 2 MB or smaller.');
      return;
    }
    try {
      const base64 = await fileToBase64(file);
      const previewUrl = `data:${mimeType};base64,${base64}`;
      setImageFile({
        filename: file.name,
        mimeType,
        base64,
        previewUrl,
        sizeBytes: file.size,
      });
    } catch {
      setApplyError('Could not read the selected image.');
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedJob) return;
    setApplyError(null);
    const fieldsCfg = selectedJob.applicationFields ?? DEFAULT_JOB_APPLICATION_FIELDS;

    if (fullName.trim().length < 2) {
      setApplyError('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setApplyError('Please enter a valid email address.');
      return;
    }
    if (phone.replace(/[^0-9]/g, '').length < 6) {
      setApplyError('Please enter a valid contact number.');
      return;
    }
    if (!whatsappAvailable) {
      setApplyError('Please select whether this number is available on WhatsApp (Yes or No).');
      return;
    }
    if (fieldsCfg.showImage && fieldsCfg.requireImage && !imageFile) {
      setApplyError(
        `Please upload a required image for "${fieldsCfg.imageLabel}" (JPG, PNG, or WebP, max 2 MB).`
      );
      return;
    }
    if (fieldsCfg.requireLocation && location.trim().length < 2) {
      setApplyError('Please enter your city / country and timezone.');
      return;
    }
    if (fieldsCfg.requireLinkedin && !linkedinUrl.trim()) {
      setApplyError('Please provide your LinkedIn profile URL.');
      return;
    }
    if (fieldsCfg.requireGithub && !githubUrl.trim()) {
      setApplyError('Please provide your GitHub / research profile URL.');
      return;
    }
    if (fieldsCfg.requirePortfolio && !portfolioUrl.trim()) {
      setApplyError('Please provide your portfolio / website URL.');
      return;
    }
    if (fieldsCfg.requireYearsExperience && !yearsExperience.trim()) {
      setApplyError('Please enter your years of experience.');
      return;
    }
    if (fieldsCfg.requireExpectedCompensation && !expectedCompensation.trim()) {
      setApplyError('Please enter your expected compensation.');
      return;
    }
    if (fieldsCfg.requireNoticePeriod && !noticePeriod.trim()) {
      setApplyError('Please enter your notice period / availability.');
      return;
    }
    if (fieldsCfg.requireResume && !resumeFile && !resumeUrl.trim()) {
      setApplyError('Please upload your resume / CV file or provide a resume link.');
      return;
    }
    if (fieldsCfg.requireCoverLetter && coverLetter.trim().length < 10) {
      setApplyError('Please write a short cover letter (at least 10 characters).');
      return;
    }
    for (const q of selectedJob.screeningQuestions) {
      if (q.required && !String(answers[q.id] ?? '').trim()) {
        setApplyError(`Please answer: "${q.label}"`);
        return;
      }
    }

    setApplyBusy(true);
    try {
      const res = await siteFetch(`/api/public/jobs/${selectedJob.id}/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          whatsappAvailable,
          location: location.trim(),
          linkedinUrl: linkedinUrl.trim(),
          githubUrl: githubUrl.trim(),
          portfolioUrl: portfolioUrl.trim(),
          resumeUrl: resumeUrl.trim(),
          resumeFile: resumeFile
            ? {
                filename: resumeFile.filename,
                mimeType: resumeFile.mimeType,
                base64: resumeFile.base64,
              }
            : null,
          imageFile: imageFile
            ? {
                filename: imageFile.filename,
                mimeType: imageFile.mimeType,
                base64: imageFile.base64,
              }
            : null,
          yearsExperience: yearsExperience.trim(),
          expectedCompensation: expectedCompensation.trim(),
          noticePeriod: noticePeriod.trim(),
          coverLetter: coverLetter.trim(),
          answers,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not submit application.');
      setApplySuccess({
        referenceCode: data.application.referenceCode,
        jobTitle: data.application.jobTitle,
        email: data.application.email,
        emailStatus: data.application.emailStatus,
      });
      setTrackRef(data.application.referenceCode);
      setTrackEmail(data.application.email);
      setJobs((prev) =>
        prev.map((j) =>
          j.id === selectedJob.id ? { ...j, applicantCount: j.applicantCount + 1 } : j
        )
      );
      // Reset fields for subsequent submissions
      setCoverLetter('');
      setAnswers({});
      setResumeFile(null);
      setImageFile(null);
      setWhatsappAvailable('');
    } catch (err) {
      setApplyError(err instanceof Error ? err.message : 'Unable to submit application.');
    } finally {
      setApplyBusy(false);
    }
  };

  const handleTrackStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError(null);
    setTrackResult(null);
    if (!trackRef.trim() || !trackEmail.trim()) {
      setTrackError('Enter both your Reference Code (QB-JOB-...) and Email address.');
      return;
    }
    setTrackBusy(true);
    try {
      const res = await siteFetch('/api/public/jobs/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          referenceCode: trackRef.trim(),
          email: trackEmail.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No matching application found.');
      setTrackResult(data.application);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Unable to check status right now.');
    } finally {
      setTrackBusy(false);
    }
  };

  const handleAskQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setAskError(null);
    setAskSuccess(null);
    if (askName.trim().length < 2) {
      setAskError('Please enter your name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(askEmail.trim())) {
      setAskError('Please enter a valid email address.');
      return;
    }
    if (askText.trim().length < 8) {
      setAskError('Please enter at least 8 characters for your question.');
      return;
    }
    setAskBusy(true);
    try {
      const res = await siteFetch('/api/public/jobs/qa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: askJobId ? Number(askJobId) : null,
          askerName: askName.trim(),
          askerEmail: askEmail.trim(),
          questionText: askText.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to submit question.');
      setAskSuccess(data.message || 'Question submitted! We will reply to your email.');
      setAskText('');
    } catch (err) {
      setAskError(err instanceof Error ? err.message : 'Unable to send question.');
    } finally {
      setAskBusy(false);
    }
  };

  const copyRefCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 1800);
  };

  const renderScreeningField = (q: JobScreeningQuestion) => {
    const val = answers[q.id] ?? '';
    const update = (next: string) => setAnswers((prev) => ({ ...prev, [q.id]: next }));
    const commonClass =
      'w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0B1018] text-xs text-slate-900 dark:text-[#F4F7FB] focus:outline-none focus:border-[#4D8DFF]';

    if (q.type === 'long_text') {
      return (
        <textarea
          rows={3}
          required={q.required}
          value={val}
          onChange={(e) => update(e.target.value)}
          placeholder={q.placeholder || 'Write your answer...'}
          className={commonClass}
        />
      );
    }
    if (q.type === 'yes_no') {
      return (
        <div className="flex gap-2">
          {['Yes', 'No'].map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => update(opt)}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                val === opt
                  ? 'border-[#00D084] bg-[#00D084]/15 text-emerald-700 dark:text-[#00D084]'
                  : 'qx-hairline qx-text-muted hover:text-slate-900 dark:hover:text-[#F4F7FB]'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      );
    }
    if (q.type === 'select' && q.options?.length) {
      return (
        <select
          required={q.required}
          value={val}
          onChange={(e) => update(e.target.value)}
          className={commonClass}
        >
          <option value="">Select an option...</option>
          {q.options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      );
    }
    return (
      <input
        type={q.type === 'number' ? 'number' : q.type === 'url' ? 'url' : 'text'}
        required={q.required}
        value={val}
        onChange={(e) => update(e.target.value)}
        placeholder={q.placeholder || (q.type === 'url' ? 'https://...' : '')}
        className={commonClass}
      />
    );
  };

  return (
    <div className="space-y-8 pb-8">
      {/* Editorial Hero */}
      <div className="relative overflow-hidden rounded-2xl border qx-hairline qx-surface p-6 sm:p-8 lg:p-10">
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-8 space-y-3">
            <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.14em] text-[#35D5F2]">
              <Sparkles className="w-3.5 h-3.5" />
              Careers &amp; Open Roles · Zorted Labs
            </div>
            <h1 className="text-3xl sm:text-4xl font-display font-extrabold tracking-tight text-slate-900 dark:text-[#F4F7FB]">
              Build the Infrastructure Behind Market Intelligence
            </h1>
            <p className="text-xs sm:text-sm qx-text-muted max-w-2xl leading-relaxed">
              Explore live positions managed directly by our hiring team, complete each role&apos;s
              tailored application form, track your review stage in real time, and ask questions
              straight to Zorted Labs.
            </p>
            <div className="flex flex-wrap gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setViewMode('roles')}
                className={`qb-tactile inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
                  viewMode === 'roles'
                    ? 'bg-[#00D084] text-[#07090D]'
                    : 'border qx-hairline text-slate-800 dark:text-[#F4F7FB] hover:border-[#00D084]/50'
                }`}
              >
                <Briefcase className="w-3.5 h-3.5" />
                Open Roles ({jobs.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('track')}
                className={`qb-tactile inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
                  viewMode === 'track'
                    ? 'bg-[#4D8DFF] text-white'
                    : 'border qx-hairline text-slate-800 dark:text-[#F4F7FB] hover:border-[#4D8DFF]/50'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                Track Application
              </button>
              <button
                type="button"
                onClick={() => setViewMode('qa')}
                className={`qb-tactile inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
                  viewMode === 'qa'
                    ? 'bg-[#35D5F2] text-[#07090D]'
                    : 'border qx-hairline text-slate-800 dark:text-[#F4F7FB] hover:border-[#35D5F2]/50'
                }`}
              >
                <HelpCircle className="w-3.5 h-3.5" />
                Q&amp;A &amp; Ask Desk ({questions.length})
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 grid grid-cols-2 gap-3">
            {[
              { label: 'Open Positions', value: String(jobs.length), accent: 'text-emerald-600 dark:text-[#00D084]' },
              { label: 'Departments', value: String(departments.length || 0), accent: 'text-[#2563EB] dark:text-[#4D8DFF]' },
              { label: 'Published Q&A', value: String(questions.length), accent: 'text-sky-700 dark:text-[#35D5F2]' },
              { label: 'Review Target', value: '2–4 Days', accent: 'text-amber-600 dark:text-[#F5B942]' },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl border qx-hairline bg-slate-50/70 dark:bg-[#0B1018]/80 p-3.5"
              >
                <div className={`text-xl font-mono font-bold tabular-nums ${stat.accent}`}>
                  {stat.value}
                </div>
                <div className="text-[11px] qx-text-muted mt-0.5">{stat.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ==================== OPEN ROLES TAB ==================== */}
      {viewMode === 'roles' && (
        <div className="space-y-5">
          {/* Search & Filter Bar */}
          <div className="qx-surface rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-3.5 h-3.5 qx-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search roles, skills, or location..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {['All', ...departments].map((dept) => (
                <button
                  key={dept}
                  type="button"
                  onClick={() => setSelectedDept(dept)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                    selectedDept === dept
                      ? 'border-[#4D8DFF]/60 bg-[#4D8DFF]/15 text-[#2563EB] dark:text-[#4D8DFF]'
                      : 'qx-hairline qx-text-muted hover:text-slate-900 dark:hover:text-[#F4F7FB]'
                  }`}
                >
                  {dept}
                </button>
              ))}
              <select
                value={selectedWorkMode}
                onChange={(e) =>
                  setSelectedWorkMode(e.target.value as 'all' | 'remote' | 'hybrid' | 'onsite')
                }
                aria-label="Filter by work mode"
                className="px-2.5 py-1.5 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0B1018] text-[11px] font-medium focus:outline-none focus:border-[#4D8DFF]"
              >
                <option value="all">All Work Modes</option>
                <option value="remote">Remote</option>
                <option value="hybrid">Hybrid</option>
                <option value="onsite">On-Site</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="qx-surface rounded-2xl p-12 flex flex-col items-center justify-center gap-2 text-xs qx-text-muted">
              <Loader2 className="w-5 h-5 animate-spin text-[#4D8DFF]" />
              Loading open positions...
            </div>
          ) : loadError ? (
            <div className="qx-surface rounded-2xl p-6 text-center text-xs text-rose-400">
              {loadError}
            </div>
          ) : filteredJobs.length === 0 ? (
            <div className="qx-surface rounded-2xl p-10 text-center space-y-2">
              <div className="text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                No matching open roles found
              </div>
              <p className="text-xs qx-text-muted">
                Try clearing your filters, or ask our team about upcoming opportunities via Q&amp;A.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedDept('All');
                  setSelectedWorkMode('all');
                }}
                className="mt-2 px-3 py-1.5 rounded-lg border qx-hairline text-xs font-medium text-[#4D8DFF]"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredJobs.map((job) => (
                <div
                  key={job.id}
                  className="group qx-surface rounded-2xl p-6 flex flex-col justify-between gap-4 border qx-hairline hover:border-[#4D8DFF]/45 transition-all"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                          <span className="text-[#4D8DFF]">{job.department}</span>
                          <span className="qx-text-muted">·</span>
                          <span className="qx-text-muted">{WORK_MODE_LABELS[job.workMode]}</span>
                          {job.featured && (
                            <span className="px-1.5 py-0.5 rounded bg-[#00D084]/15 text-emerald-700 dark:text-[#00D084] text-[10px] uppercase tracking-wider font-bold">
                              Priority
                            </span>
                          )}
                        </div>
                        <h2 className="text-lg font-display font-bold text-slate-900 dark:text-[#F4F7FB] group-hover:text-[#4D8DFF] transition-colors">
                          {job.title}
                        </h2>
                      </div>
                      <span className="px-2 py-1 rounded-md border qx-hairline text-[10px] font-mono uppercase qx-text-muted shrink-0">
                        {EMPLOYMENT_TYPE_LABELS[job.employmentType]}
                      </span>
                    </div>

                    <p className="text-xs qx-text-muted leading-relaxed line-clamp-2">
                      {job.summary || job.description}
                    </p>

                    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] qx-text-muted font-mono">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#35D5F2]" />
                        {job.location}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3 h-3 text-[#4D8DFF]" />
                        {EXPERIENCE_LEVEL_LABELS[job.experienceLevel]}
                      </span>
                      {job.compensationRange && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-[#00D084]">
                          {job.compensationRange}
                        </span>
                      )}
                      {job.applicationDeadline && (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-[#F5B942]">
                          <Calendar className="w-3 h-3" />
                          Deadline: {job.applicationDeadline}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t qx-hairline flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-mono qx-text-muted">
                      {job.screeningQuestions.length} role question
                      {job.screeningQuestions.length === 1 ? '' : 's'} · {job.headcount} opening
                      {job.headcount === 1 ? '' : 's'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openRoleDrawer(job, 'details')}
                        className="px-3 py-1.5 rounded-lg border qx-hairline text-xs font-medium text-slate-800 dark:text-[#F4F7FB] hover:border-[#4D8DFF]/50 transition-colors"
                      >
                        Role Details
                      </button>
                      <button
                        type="button"
                        onClick={() => openRoleDrawer(job, 'apply')}
                        className="qb-tactile inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#00D084] text-[#07090D] text-xs font-bold"
                      >
                        Apply Now <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Hiring Process Strip */}
          <div className="qx-surface rounded-2xl p-6 space-y-4">
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#4D8DFF]">
              Transparent Hiring Process
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { step: '01', title: 'Apply & Questions', desc: 'Submit your CV or links plus concise role-specific screening answers.' },
                { step: '02', title: 'Human Desk Review', desc: 'Hiring leads read every submission directly within 2–4 business days.' },
                { step: '03', title: 'Intro & Practical Session', desc: 'A 25-min conversation followed by a focused, real-world working sample.' },
                { step: '04', title: 'Offer & Onboarding', desc: 'Fast feedback, clear compensation, and async-friendly global onboarding.' },
              ].map((s) => (
                <div
                  key={s.step}
                  className="p-4 rounded-xl border qx-hairline bg-slate-50/60 dark:bg-[#0B1018]/70 space-y-1.5"
                >
                  <div className="text-[11px] font-mono text-[#35D5F2]">{s.step}</div>
                  <div className="text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                    {s.title}
                  </div>
                  <p className="text-xs qx-text-muted leading-relaxed">{s.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TRACK APPLICATION TAB ==================== */}
      {viewMode === 'track' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleTrackStatus}
            className="lg:col-span-5 qx-surface rounded-2xl p-6 space-y-4"
          >
            <div className="space-y-1">
              <h2 className="text-lg font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                Track Your Application
              </h2>
              <p className="text-xs qx-text-muted">
                Enter the reference code from your confirmation screen or email along with your
                email address to check live review progress.
              </p>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="font-medium qx-text-muted">Reference Code *</span>
              <input
                type="text"
                required
                value={trackRef}
                onChange={(e) => setTrackRef(e.target.value)}
                placeholder="QB-JOB-..."
                className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0B1018] font-mono text-xs uppercase focus:outline-none focus:border-[#4D8DFF]"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium qx-text-muted">Email Address *</span>
              <input
                type="email"
                required
                value={trackEmail}
                onChange={(e) => setTrackEmail(e.target.value)}
                placeholder="you@domain.com"
                className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
              />
            </label>
            {trackError && (
              <div className="p-3 rounded-lg border border-rose-500/35 bg-rose-500/10 text-xs text-rose-300">
                {trackError}
              </div>
            )}
            <button
              type="submit"
              disabled={trackBusy}
              className="qb-tactile w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#4D8DFF] text-white text-xs font-bold disabled:opacity-60"
            >
              {trackBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              Check Application Status
            </button>
          </form>

          <div className="lg:col-span-7 qx-surface rounded-2xl p-6 flex flex-col justify-center">
            {!trackResult ? (
              <div className="text-center py-10 space-y-2">
                <Clock className="w-8 h-8 qx-text-muted mx-auto opacity-50" />
                <div className="text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                  Live Hiring Stage Timeline
                </div>
                <p className="text-xs qx-text-muted max-w-sm mx-auto">
                  Once matched, you will see your exact stage, last update timestamp, and any
                  scheduled interview details here.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b qx-hairline pb-4">
                  <div>
                    <div className="text-[11px] font-mono text-[#35D5F2]">
                      {trackResult.referenceCode}
                    </div>
                    <h3 className="text-xl font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                      {trackResult.jobTitle}
                    </h3>
                    <div className="text-xs qx-text-muted mt-0.5">
                      Candidate: {trackResult.fullName}
                    </div>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold border ${
                      JOB_STAGE_META[trackResult.stage].colorClass
                    }`}
                  >
                    {JOB_STAGE_META[trackResult.stage].label}
                  </span>
                </div>

                {trackResult.stage !== 'rejected' && trackResult.stage !== 'withdrawn' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                    {TIMELINE_STAGES.map((st, idx) => {
                      const currentIdx = TIMELINE_STAGES.indexOf(trackResult.stage);
                      const active = idx <= currentIdx;
                      return (
                        <div
                          key={st}
                          className={`p-2.5 rounded-lg border text-center ${
                            active
                              ? 'border-[#00D084]/45 bg-[#00D084]/10 text-emerald-700 dark:text-[#00D084]'
                              : 'qx-hairline qx-text-muted opacity-55'
                          }`}
                        >
                          <div className="text-[10px] font-mono">0{idx + 1}</div>
                          <div className="text-[11px] font-semibold mt-0.5">
                            {JOB_STAGE_META[st].label}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl border qx-hairline bg-slate-50 dark:bg-[#0B1018] text-xs qx-text-muted">
                    This application is marked as <strong>{JOB_STAGE_META[trackResult.stage].label}</strong>.
                    Thank you for your interest in Zorted Labs.
                  </div>
                )}

                {trackResult.interviewScheduledAt && (
                  <div className="p-4 rounded-xl border border-amber-500/35 bg-amber-500/10 space-y-1.5 text-xs">
                    <div className="font-semibold text-amber-200 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      Interview Scheduled: {trackResult.interviewScheduledAt}
                    </div>
                    {trackResult.interviewLink && (
                      <a
                        href={trackResult.interviewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#35D5F2] hover:underline font-mono"
                      >
                        Join Meeting <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap gap-4 text-[11px] font-mono qx-text-muted">
                  <span>Submitted: {new Date(trackResult.createdAt).toLocaleDateString()}</span>
                  <span>Last Updated: {new Date(trackResult.updatedAt).toLocaleString()}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== Q&A & ASK DESK TAB ==================== */}
      {viewMode === 'qa' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 qx-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={qaSearch}
                  onChange={(e) => setQaSearch(e.target.value)}
                  placeholder="Search careers Q&A..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border qx-hairline bg-white dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
                />
              </div>
              <select
                value={qaFilterJobId}
                onChange={(e) => setQaFilterJobId(e.target.value)}
                aria-label="Filter Q&A by role"
                className="px-3 py-2 rounded-lg border qx-hairline bg-white dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
              >
                <option value="all">All Topics</option>
                <option value="general">General Hiring</option>
                {jobs.map((j) => (
                  <option key={j.id} value={String(j.id)}>
                    {j.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2.5">
              {filteredQuestions.map((item) => {
                const expanded = openQaId === item.id;
                return (
                  <div key={item.id} className="qx-surface rounded-xl overflow-hidden border qx-hairline">
                    <button
                      type="button"
                      onClick={() => setOpenQaId(expanded ? null : item.id)}
                      aria-expanded={expanded}
                      className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left"
                    >
                      <div className="space-y-0.5">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-[#35D5F2]">
                          {item.jobTitle || 'General Careers'}
                        </div>
                        <div className="text-xs sm:text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                          {item.questionText}
                        </div>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 qx-text-muted shrink-0 transition-transform ${
                          expanded ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {expanded && (
                      <div className="px-5 pb-4 pt-2.5 border-t qx-hairline text-xs sm:text-sm qx-text-muted leading-relaxed whitespace-pre-line">
                        {item.answerText}
                      </div>
                    )}
                  </div>
                );
              })}
              {filteredQuestions.length === 0 && (
                <div className="qx-surface rounded-xl p-6 text-center text-xs qx-text-muted">
                  No published answers match your filter. Ask a new question on the right!
                </div>
              )}
            </div>
          </div>

          <form
            onSubmit={handleAskQuestion}
            className="lg:col-span-5 qx-surface rounded-2xl p-6 space-y-4 h-fit"
          >
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#35D5F2]">
                <MessageSquare className="w-3.5 h-3.5" />
                Ask the Hiring Desk
              </div>
              <h2 className="text-lg font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                Have a Question About a Role?
              </h2>
              <p className="text-xs qx-text-muted">
                Questions go directly to our Admin Panel. We will reply to your email and may
                publish helpful answers in the Q&amp;A above.
              </p>
            </div>

            {askSuccess && (
              <div className="p-3 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-xs text-emerald-300 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{askSuccess}</span>
              </div>
            )}
            {askError && (
              <div className="p-3 rounded-lg border border-rose-500/35 bg-rose-500/10 text-xs text-rose-300">
                {askError}
              </div>
            )}

            <label className="block space-y-1 text-xs">
              <span className="font-medium qx-text-muted">Your Name *</span>
              <input
                type="text"
                required
                value={askName}
                onChange={(e) => setAskName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium qx-text-muted">Your Email *</span>
              <input
                type="email"
                required
                value={askEmail}
                onChange={(e) => setAskEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium qx-text-muted">Related Role (Optional)</span>
              <select
                value={askJobId}
                onChange={(e) => setAskJobId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
              >
                <option value="">General Careers Question</option>
                {jobs.map((j) => (
                  <option key={j.id} value={String(j.id)}>
                    {j.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium qx-text-muted">Your Question *</span>
              <textarea
                rows={4}
                required
                value={askText}
                onChange={(e) => setAskText(e.target.value)}
                placeholder="Ask about remote overlap, tech stack, interview format, visas, etc."
                className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
              />
            </label>
            <button
              type="submit"
              disabled={askBusy}
              className="qb-tactile w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#00D084] text-[#07090D] text-xs font-bold disabled:opacity-60"
            >
              {askBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Submit Question
            </button>
          </form>
        </div>
      )}

      {/* ==================== ROLE DETAIL & APPLICATION MODAL ==================== */}
      {selectedJob && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={selectedJob.title}
          onClick={() => setSelectedJob(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[92vh] rounded-2xl border border-white/10 bg-white dark:bg-[#0B1018] shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-6 py-4 border-b qx-hairline flex items-start justify-between gap-4 shrink-0 bg-slate-50 dark:bg-[#0E141F]">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                  <span className="text-[#4D8DFF]">{selectedJob.department}</span>
                  <span className="qx-text-muted">·</span>
                  <span className="qx-text-muted">{selectedJob.location}</span>
                  <span className="qx-text-muted">·</span>
                  <span className="qx-text-muted">{WORK_MODE_LABELS[selectedJob.workMode]}</span>
                </div>
                <h2 className="text-xl font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                  {selectedJob.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedJob(null)}
                aria-label="Close role dialog"
                className="p-1.5 rounded-lg border qx-hairline qx-text-muted hover:text-slate-900 dark:hover:text-[#F4F7FB]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Sub-tabs */}
            <div className="px-6 py-2.5 border-b qx-hairline flex items-center gap-2 shrink-0">
              {(
                [
                  { id: 'details', label: 'Role Details' },
                  { id: 'apply', label: `Apply Now (${selectedJob.screeningQuestions.length} Qs)` },
                  {
                    id: 'qa',
                    label: `Role Q&A (${questions.filter((q) => q.jobId === selectedJob.id).length})`,
                  },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDrawerTab(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    drawerTab === t.id
                      ? 'bg-[#4D8DFF]/15 text-[#2563EB] dark:text-[#4D8DFF] border border-[#4D8DFF]/40'
                      : 'qx-text-muted hover:text-slate-900 dark:hover:text-[#F4F7FB]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Scrollable Body */}
            <div className="p-6 overflow-y-auto space-y-6 flex-1">
              {drawerTab === 'details' && (
                <div className="space-y-6 text-xs sm:text-sm">
                  <div className="flex flex-wrap gap-2.5 text-[11px] font-mono">
                    <span className="px-2.5 py-1 rounded-md border qx-hairline inline-flex items-center gap-1.5">
                      <Building2 className="w-3 h-3 text-[#4D8DFF]" />
                      {EMPLOYMENT_TYPE_LABELS[selectedJob.employmentType]}
                    </span>
                    <span className="px-2.5 py-1 rounded-md border qx-hairline inline-flex items-center gap-1.5">
                      <Globe className="w-3 h-3 text-[#35D5F2]" />
                      {WORK_MODE_LABELS[selectedJob.workMode]}
                    </span>
                    {selectedJob.compensationRange && (
                      <span className="px-2.5 py-1 rounded-md border border-[#00D084]/35 bg-[#00D084]/10 text-emerald-700 dark:text-[#00D084]">
                        {selectedJob.compensationRange}
                      </span>
                    )}
                  </div>

                  <p className="qx-text-muted leading-relaxed whitespace-pre-line">
                    {selectedJob.description || selectedJob.summary}
                  </p>

                  {selectedJob.responsibilities.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                        What You Will Do
                      </h3>
                      <ul className="space-y-1.5 qx-text-muted list-disc pl-5">
                        {selectedJob.responsibilities.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {selectedJob.requirements.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                        What We Look For
                      </h3>
                      <ul className="space-y-1.5 qx-text-muted list-disc pl-5">
                        {selectedJob.requirements.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {selectedJob.benefits.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-sm font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                        Benefits &amp; Environment
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {selectedJob.benefits.map((b, i) => (
                          <div
                            key={i}
                            className="p-2.5 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#101722] text-xs flex items-start gap-2"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#00D084] shrink-0 mt-0.5" />
                            <span>{b}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setDrawerTab('apply')}
                      className="qb-tactile inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#00D084] text-[#07090D] text-xs font-bold"
                    >
                      Proceed to Application Form <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {drawerTab === 'apply' && applySuccess && (
                <div className="py-8 max-w-lg mx-auto text-center space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-[#00D084]/15 text-[#00D084] mx-auto flex items-center justify-center">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h3 className="text-xl font-display font-bold text-slate-900 dark:text-[#F4F7FB]">
                    Application Submitted!
                  </h3>
                  <p className="text-xs sm:text-sm qx-text-muted leading-relaxed">
                    Thank you for applying for <strong>{applySuccess.jobTitle}</strong>. Save your
                    reference code below to track your review stage anytime:
                  </p>
                  <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#00D084]/40 bg-[#00D084]/10 font-mono text-sm font-bold text-emerald-700 dark:text-[#00D084]">
                    <span>{applySuccess.referenceCode}</span>
                    <button
                      type="button"
                      onClick={() => copyRefCode(applySuccess.referenceCode)}
                      className="p-1 rounded hover:bg-white/10"
                      title="Copy reference code"
                    >
                      {copiedRef ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <p className="text-[11px] qx-text-muted">
                    Your application is safely logged for {applySuccess.email}. Save your reference
                    code above to track your status anytime.
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedJob(null);
                        setViewMode('track');
                      }}
                      className="px-4 py-2 rounded-lg bg-[#4D8DFF] text-white text-xs font-bold"
                    >
                      Track My Application
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedJob(null)}
                      className="px-4 py-2 rounded-lg border qx-hairline text-xs font-medium"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}

              {drawerTab === 'apply' && !applySuccess && (() => {
                const appFields = selectedJob.applicationFields ?? DEFAULT_JOB_APPLICATION_FIELDS;
                return (
                <form onSubmit={handleSubmitApplication} className="space-y-5">
                  {applyError && (
                    <div className="p-3 rounded-lg border border-rose-500/35 bg-rose-500/10 text-xs text-rose-300">
                      {applyError}
                    </div>
                  )}

                  {/* Applicant Image Upload (Mandatory by Default) */}
                  {appFields.showImage && (
                    <div className="p-4 rounded-xl border qx-hairline bg-slate-50/70 dark:bg-[#0E141F] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-slate-900 dark:text-[#F4F7FB] flex items-center gap-1.5">
                          <ImageIcon className="w-3.5 h-3.5 text-[#35D5F2]" />
                          <span>{appFields.imageLabel || 'Profile / Applicant Photo'}</span>
                          {appFields.requireImage && <span className="text-rose-400">*</span>}
                        </div>
                        {appFields.requireImage && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded border border-rose-500/35 bg-rose-500/10 text-rose-300">
                            Mandatory
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] qx-text-muted">{appFields.imageHelper}</p>
                      <div className="flex flex-wrap items-center gap-4">
                        {imageFile ? (
                          <div className="w-20 h-20 rounded-xl overflow-hidden border border-[#00D084]/45 bg-black/20 shrink-0">
                            <img
                              src={imageFile.previewUrl}
                              alt="Uploaded preview"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ) : (
                          <div className="w-20 h-20 rounded-xl border border-dashed border-[#35D5F2]/40 bg-[#35D5F2]/5 shrink-0 flex items-center justify-center">
                            <ImageIcon className="w-6 h-6 text-[#35D5F2]/70" />
                          </div>
                        )}
                        <div className="flex-1 min-w-[200px] space-y-2">
                          <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-dashed border-[#4D8DFF]/45 bg-[#4D8DFF]/5 hover:bg-[#4D8DFF]/10 text-xs cursor-pointer transition-colors">
                            <Upload className="w-3.5 h-3.5 text-[#4D8DFF]" />
                            <span>
                              {imageFile
                                ? `Replace Image (${imageFile.filename} · ${Math.round(imageFile.sizeBytes / 1024)} KB)`
                                : 'Upload Image (JPG, PNG, WebP · max 2 MB)'}
                            </span>
                            <input
                              type="file"
                              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                              onChange={handleImageUpload}
                              className="sr-only"
                            />
                          </label>
                          {imageFile && (
                            <div>
                              <button
                                type="button"
                                onClick={() => setImageFile(null)}
                                className="text-[11px] text-rose-400 hover:underline"
                              >
                                Remove uploaded image
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <label className="space-y-1 text-xs">
                      <span className="font-medium qx-text-muted">
                        Full Name <span className="text-rose-400">*</span>
                      </span>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0E141F] text-xs focus:outline-none focus:border-[#4D8DFF]"
                      />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-medium qx-text-muted">
                        Email Address <span className="text-rose-400">*</span>
                      </span>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0E141F] text-xs focus:outline-none focus:border-[#4D8DFF]"
                      />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-medium qx-text-muted">
                        Contact No <span className="text-rose-400">*</span>
                      </span>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+1 ..."
                        className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0E141F] text-xs focus:outline-none focus:border-[#4D8DFF]"
                      />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-medium qx-text-muted">
                        WhatsApp Available? <span className="text-rose-400">*</span>
                      </span>
                      <select
                        required
                        value={whatsappAvailable}
                        onChange={(e) => setWhatsappAvailable(e.target.value as '' | 'yes' | 'no')}
                        className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0E141F] text-xs focus:outline-none focus:border-[#4D8DFF]"
                      >
                        <option value="">Select Yes or No...</option>
                        <option value="yes">Yes — available on WhatsApp</option>
                        <option value="no">No — calls / SMS only</option>
                      </select>
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-medium qx-text-muted">
                        City / Country &amp; Timezone{' '}
                        {appFields.requireLocation && <span className="text-rose-400">*</span>}
                      </span>
                      <input
                        type="text"
                        required={appFields.requireLocation}
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder="e.g., Singapore (UTC+8)"
                        className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0E141F] text-xs focus:outline-none focus:border-[#4D8DFF]"
                      />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-medium qx-text-muted">
                        LinkedIn URL{' '}
                        {appFields.requireLinkedin && <span className="text-rose-400">*</span>}
                      </span>
                      <input
                        type="url"
                        required={appFields.requireLinkedin}
                        value={linkedinUrl}
                        onChange={(e) => setLinkedinUrl(e.target.value)}
                        placeholder="https://linkedin.com/in/..."
                        className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0E141F] text-xs focus:outline-none focus:border-[#4D8DFF]"
                      />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-medium qx-text-muted">
                        GitHub / Research Profile{' '}
                        {appFields.requireGithub && <span className="text-rose-400">*</span>}
                      </span>
                      <input
                        type="url"
                        required={appFields.requireGithub}
                        value={githubUrl}
                        onChange={(e) => setGithubUrl(e.target.value)}
                        placeholder="https://github.com/..."
                        className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0E141F] text-xs focus:outline-none focus:border-[#4D8DFF]"
                      />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-medium qx-text-muted">
                        Portfolio / Website{' '}
                        {appFields.requirePortfolio && <span className="text-rose-400">*</span>}
                      </span>
                      <input
                        type="url"
                        required={appFields.requirePortfolio}
                        value={portfolioUrl}
                        onChange={(e) => setPortfolioUrl(e.target.value)}
                        placeholder="https://..."
                        className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0E141F] text-xs focus:outline-none focus:border-[#4D8DFF]"
                      />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-medium qx-text-muted">
                        Years of Experience{' '}
                        {appFields.requireYearsExperience && (
                          <span className="text-rose-400">*</span>
                        )}
                      </span>
                      <input
                        type="text"
                        required={appFields.requireYearsExperience}
                        value={yearsExperience}
                        onChange={(e) => setYearsExperience(e.target.value)}
                        placeholder="e.g., 4 years"
                        className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0E141F] text-xs focus:outline-none focus:border-[#4D8DFF]"
                      />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-medium qx-text-muted">
                        Expected Compensation{' '}
                        {appFields.requireExpectedCompensation && (
                          <span className="text-rose-400">*</span>
                        )}
                      </span>
                      <input
                        type="text"
                        required={appFields.requireExpectedCompensation}
                        value={expectedCompensation}
                        onChange={(e) => setExpectedCompensation(e.target.value)}
                        placeholder="e.g., $120k / yr"
                        className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0E141F] text-xs focus:outline-none focus:border-[#4D8DFF]"
                      />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-medium qx-text-muted">
                        Notice Period / Availability{' '}
                        {appFields.requireNoticePeriod && <span className="text-rose-400">*</span>}
                      </span>
                      <input
                        type="text"
                        required={appFields.requireNoticePeriod}
                        value={noticePeriod}
                        onChange={(e) => setNoticePeriod(e.target.value)}
                        placeholder="e.g., Immediate / 2 weeks"
                        className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0E141F] text-xs focus:outline-none focus:border-[#4D8DFF]"
                      />
                    </label>
                  </div>

                  {/* Resume Upload or Link */}
                  <div className="p-4 rounded-xl border qx-hairline bg-slate-50/70 dark:bg-[#0E141F] space-y-3">
                    <div className="text-xs font-semibold text-slate-900 dark:text-[#F4F7FB] flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-[#35D5F2]" />
                      Resume / CV (Upload File or Paste Link){' '}
                      {appFields.requireResume && <span className="text-rose-400">*</span>}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                      <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-dashed border-[#4D8DFF]/45 bg-[#4D8DFF]/5 hover:bg-[#4D8DFF]/10 text-xs cursor-pointer transition-colors">
                        <Upload className="w-3.5 h-3.5 text-[#4D8DFF]" />
                        <span className="truncate">
                          {resumeFile
                            ? `${resumeFile.filename} (${Math.round(resumeFile.sizeBytes / 1024)} KB)`
                            : 'Upload PDF / DOC / DOCX / TXT (max 2 MB)'}
                        </span>
                        <input
                          type="file"
                          accept=".pdf,.doc,.docx,.txt,.md"
                          onChange={handleResumeUpload}
                          className="sr-only"
                        />
                      </label>
                      <input
                        type="url"
                        value={resumeUrl}
                        onChange={(e) => setResumeUrl(e.target.value)}
                        placeholder="Or paste Google Drive / Notion CV URL"
                        className="w-full px-3 py-2.5 rounded-lg border qx-hairline bg-white dark:bg-[#0B1018] text-xs focus:outline-none focus:border-[#4D8DFF]"
                      />
                    </div>
                    {resumeFile && (
                      <button
                        type="button"
                        onClick={() => setResumeFile(null)}
                        className="text-[11px] text-rose-400 hover:underline"
                      >
                        Remove uploaded file
                      </button>
                    )}
                  </div>

                  {/* Role-Specific Screening Questions */}
                  {selectedJob.screeningQuestions.length > 0 && (
                    <div className="space-y-3.5 pt-2 border-t qx-hairline">
                      <div className="text-xs font-mono uppercase tracking-[0.12em] text-[#35D5F2]">
                        Role Screening Questions
                      </div>
                      {selectedJob.screeningQuestions.map((q) => (
                        <div key={q.id} className="space-y-1.5 text-xs">
                          <label className="font-medium text-slate-800 dark:text-[#F4F7FB] block">
                            {q.label} {q.required && <span className="text-rose-400">*</span>}
                          </label>
                          {renderScreeningField(q)}
                        </div>
                      ))}
                    </div>
                  )}

                  <label className="block space-y-1 text-xs">
                    <span className="font-medium qx-text-muted">
                      Cover Letter / Note to Team{' '}
                      {appFields.requireCoverLetter && <span className="text-rose-400">*</span>}
                    </span>
                    <textarea
                      rows={4}
                      required={appFields.requireCoverLetter}
                      value={coverLetter}
                      onChange={(e) => setCoverLetter(e.target.value)}
                      placeholder="Why are you excited about building with Zorted Labs?"
                      className="w-full px-3 py-2 rounded-lg border qx-hairline bg-slate-50 dark:bg-[#0E141F] text-xs focus:outline-none focus:border-[#4D8DFF]"
                    />
                  </label>

                  <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t qx-hairline">
                    <button
                      type="button"
                      onClick={() => setSelectedJob(null)}
                      className="px-4 py-2 rounded-lg border qx-hairline text-xs font-medium"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={applyBusy}
                      className="qb-tactile inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#00D084] text-[#07090D] text-xs font-bold disabled:opacity-60"
                    >
                      {applyBusy ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Submitting...
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          Submit Application
                        </>
                      )}
                    </button>
                  </div>
                </form>
                );
              })()}

              {drawerTab === 'qa' && (
                <div className="space-y-4">
                  {questions.filter((q) => q.jobId === selectedJob.id).length === 0 ? (
                    <div className="text-xs qx-text-muted py-6 text-center">
                      No role-specific Q&amp;A published yet. Ask a question from the main Q&amp;A
                      tab and our team will reply directly!
                    </div>
                  ) : (
                    questions
                      .filter((q) => q.jobId === selectedJob.id)
                      .map((q) => (
                        <div key={q.id} className="p-4 rounded-xl border qx-hairline space-y-1.5">
                          <div className="text-xs font-bold text-slate-900 dark:text-[#F4F7FB]">
                            {q.questionText}
                          </div>
                          <div className="text-xs qx-text-muted leading-relaxed">{q.answerText}</div>
                        </div>
                      ))
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setAskJobId(String(selectedJob.id));
                      setSelectedJob(null);
                      setViewMode('qa');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#35D5F2] hover:underline"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Ask a question about {selectedJob.title}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
