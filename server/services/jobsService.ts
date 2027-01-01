import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  jobApplicationEmails,
  jobApplications,
  jobPostings,
  jobQuestions,
} from '../../src/db/schema.ts';
import {
  DEFAULT_JOB_APPLICATION_FIELDS,
  JOB_EMAIL_TEMPLATES,
  JobApplicationDto,
  JobApplicationEmailDto,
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
} from '../../src/types/jobs.ts';
import {
  isValidEmail,
  stripCrlf,
} from './mailService.ts';

const VALID_WORK_MODES = new Set<JobWorkMode>(['remote', 'hybrid', 'onsite']);
const VALID_EMP_TYPES = new Set<JobEmploymentType>([
  'full_time',
  'part_time',
  'contract',
  'internship',
]);
const VALID_EXP_LEVELS = new Set<JobExperienceLevel>(['entry', 'mid', 'senior', 'lead']);
const VALID_JOB_STATUSES = new Set<JobStatus>(['open', 'draft', 'paused', 'closed']);
const VALID_STAGES = new Set<JobApplicationStage>([
  'new',
  'reviewing',
  'shortlisted',
  'interview',
  'offer',
  'hired',
  'rejected',
  'withdrawn',
]);
const VALID_Q_TYPES = new Set<JobQuestionType>([
  'short_text',
  'long_text',
  'yes_no',
  'select',
  'number',
  'url',
]);
const VALID_RESUME_MIMES = new Set<string>([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
const MAX_RESUME_BYTES = 2 * 1024 * 1024; // 2 MB decoded
const VALID_IMAGE_MIMES = new Set<string>(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB decoded

function hasValidImageMagicBytes(buf: Buffer, mime: string): boolean {
  if (buf.length < 12) return false;
  if (mime === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mime === 'image/webp') {
    return (
      buf[0] === 0x52 &&
      buf[1] === 0x49 &&
      buf[2] === 0x46 &&
      buf[3] === 0x46 &&
      buf[8] === 0x57 &&
      buf[9] === 0x45 &&
      buf[10] === 0x42 &&
      buf[11] === 0x50
    );
  }
  return false;
}

function sanitizeImageFilename(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  return cleaned || 'applicant-photo.jpg';
}

function sanitizeApplicationFieldsConfig(raw: unknown): JobApplicationFieldsConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const boolOr = (k: keyof JobApplicationFieldsConfig, fallback: boolean) =>
    typeof src[k] === 'boolean' ? (src[k] as boolean) : fallback;
  const showImage = boolOr('showImage', DEFAULT_JOB_APPLICATION_FIELDS.showImage);
  const requireImage = showImage
    ? boolOr('requireImage', DEFAULT_JOB_APPLICATION_FIELDS.requireImage)
    : false;
  const imageLabel =
    stripCrlf(String(src.imageLabel ?? '')).slice(0, 80) ||
    DEFAULT_JOB_APPLICATION_FIELDS.imageLabel;
  const imageHelper =
    stripCrlf(String(src.imageHelper ?? '')).slice(0, 200) ||
    DEFAULT_JOB_APPLICATION_FIELDS.imageHelper;

  return {
    requirePhone: true,
    showImage,
    requireImage,
    imageLabel,
    imageHelper,
    requireResume: boolOr('requireResume', DEFAULT_JOB_APPLICATION_FIELDS.requireResume),
    requireLocation: boolOr('requireLocation', DEFAULT_JOB_APPLICATION_FIELDS.requireLocation),
    requireLinkedin: boolOr('requireLinkedin', DEFAULT_JOB_APPLICATION_FIELDS.requireLinkedin),
    requireGithub: boolOr('requireGithub', DEFAULT_JOB_APPLICATION_FIELDS.requireGithub),
    requirePortfolio: boolOr('requirePortfolio', DEFAULT_JOB_APPLICATION_FIELDS.requirePortfolio),
    requireYearsExperience: boolOr(
      'requireYearsExperience',
      DEFAULT_JOB_APPLICATION_FIELDS.requireYearsExperience
    ),
    requireExpectedCompensation: boolOr(
      'requireExpectedCompensation',
      DEFAULT_JOB_APPLICATION_FIELDS.requireExpectedCompensation
    ),
    requireNoticePeriod: boolOr(
      'requireNoticePeriod',
      DEFAULT_JOB_APPLICATION_FIELDS.requireNoticePeriod
    ),
    requireCoverLetter: boolOr(
      'requireCoverLetter',
      DEFAULT_JOB_APPLICATION_FIELDS.requireCoverLetter
    ),
  };
}

function slugifyTitle(raw: string): string {
  const base = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return base || `role-${Date.now().toString(36)}`;
}

export function sanitizeHttpUrl(raw: unknown): string {
  const s = stripCrlf(String(raw ?? '')).slice(0, 500);
  if (!s) return '';
  try {
    const parsed = new URL(s.startsWith('http://') || s.startsWith('https://') ? s : `https://${s}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function sanitizeStringArray(raw: unknown, maxItems = 25, maxLen = 280): string[] {
  if (!Array.isArray(raw)) {
    if (typeof raw === 'string') {
      return raw
        .split('\n')
        .map((l) => l.replace(/^[-*•\s]+/, '').trim())
        .filter(Boolean)
        .slice(0, maxItems)
        .map((l) => l.slice(0, maxLen));
    }
    return [];
  }
  return raw
    .map((item) => String(item ?? '').trim())
    .filter(Boolean)
    .slice(0, maxItems)
    .map((item) => item.slice(0, maxLen));
}

function sanitizeScreeningQuestions(raw: unknown): JobScreeningQuestion[] {
  if (!Array.isArray(raw)) return [];
  const out: JobScreeningQuestion[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < Math.min(20, raw.length); i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const label = stripCrlf(String(item.label ?? '')).slice(0, 220);
    if (!label) continue;
    let id = String(item.id ?? `q_${i + 1}`)
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .slice(0, 48);
    if (!id || seen.has(id)) id = `q_${i + 1}_${Math.random().toString(36).slice(2, 5)}`;
    seen.add(id);
    const typeCandidate = String(item.type ?? 'short_text') as JobQuestionType;
    const type: JobQuestionType = VALID_Q_TYPES.has(typeCandidate) ? typeCandidate : 'short_text';
    const options =
      type === 'select' ? sanitizeStringArray(item.options, 15, 80) : undefined;
    out.push({
      id,
      label,
      type,
      required: Boolean(item.required),
      placeholder: stripCrlf(String(item.placeholder ?? '')).slice(0, 140) || undefined,
      options: options && options.length > 0 ? options : undefined,
    });
  }
  return out;
}

function sanitizeResumeFilename(raw: string): string {
  const base = raw.split(/[\\/]/).pop() || 'resume.pdf';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return cleaned || 'resume.pdf';
}

function sanitizeCsvCell(value: unknown): string {
  let s = String(value ?? '').replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function interpolateTemplate(
  template: string,
  vars: Record<string, string>
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => vars[key] ?? '');
}

let seededOnce = false;
async function ensureJobsSeeded(): Promise<void> {
  if (seededOnce) return;
  try {
    const [{ count: jobCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(jobPostings);

    let firstJobId: number | null = null;
    if (jobCount === 0) {
      const defaults = [
        {
          slug: 'quant-researcher-multi-asset',
          title: 'Quant Researcher (Multi-Asset)',
          department: 'Quantitative Research',
          location: 'Remote (Global)',
          workMode: 'remote',
          employmentType: 'full_time',
          experienceLevel: 'senior',
          compensationRange: '$110k – $165k / yr + Performance Bonus',
          summary:
            'Design walk-forward calibration models, regime classifiers, and cross-venue execution research across crypto perpetuals and US equities.',
          description:
            'At Zorted Labs, our quantitative research desk builds transparent, empirically validated intelligence powering Qubrix. You will take ownership of multi-horizon forecasting pipelines, probability calibration (isotonic/Platt/conformal), and live paper-to-production audits without look-ahead bias.',
          responsibilitiesJson: [
            'Research and benchmark regime-switching, volatility, and statistical alpha signals across spot, perpetuals, and equities.',
            'Enforce strict purged walk-forward validation and zero-hindsight backtesting standards.',
            'Collaborate with engineering to ship production scoring engines inside TypeScript / Node and PostgreSQL pipelines.',
            'Publish concise internal research memos and public methodology notes for Qubrix Academy.',
          ],
          requirementsJson: [
            '3+ years experience in quantitative finance, econometrics, statistics, or applied ML.',
            'Strong command of time-series modeling, calibration metrics (Brier, log-loss, Sharpe), and risk management.',
            'Fluency in Python or TypeScript/SQL for reproducible data analysis.',
            'Bias toward honest empirical reporting over curve-fitted headline metrics.',
          ],
          benefitsJson: [
            '100% remote, async-friendly global schedule',
            'Competitive base salary plus research performance bonus',
            'Full access to Qubrix Institutional data feeds and cloud compute',
            'Annual hardware, conference, and learning stipend',
          ],
          screeningQuestionsJson: [
            {
              id: 'q_walk_forward',
              label: 'Briefly describe how you prevent look-ahead bias when evaluating a time-series model.',
              type: 'long_text' as const,
              required: true,
              placeholder: 'e.g., purged k-fold, embargo windows, point-in-time feature lagging...',
            },
            {
              id: 'q_markets',
              label: 'Which market asset class have you researched most deeply?',
              type: 'select' as const,
              required: true,
              options: ['Crypto Spot / Perps', 'US Equities / ETFs', 'FX / Rates', 'Commodities', 'Multi-Asset'],
            },
            {
              id: 'q_research_link',
              label: 'Link to a research paper, notebook, GitHub repo, or write-up you are proud of (optional)',
              type: 'url' as const,
              required: false,
              placeholder: 'https://github.com/...',
            },
          ],
          status: 'open',
          featured: true,
          applicationDeadline: '',
          headcount: 2,
          createdByEmail: 'system@zortedlabs.io',
        },
        {
          slug: 'senior-distributed-systems-engineer',
          title: 'Senior Distributed Systems Engineer',
          department: 'Systems Engineering',
          location: 'Remote (Global)',
          workMode: 'remote',
          employmentType: 'full_time',
          experienceLevel: 'senior',
          compensationRange: '$105k – $155k / yr + Equity',
          summary:
            'Scale real-time market ingestion, PostgreSQL analytics storage, WebSocket fan-out, and resilient alerting infrastructure.',
          description:
            'You will own the backbone of Qubrix: ingesting ticks across Binance, Bybit, and US equity venues, orchestrating scheduled grading & settlement jobs, hardening multi-tenant API security, and maintaining rock-solid uptime under high volatility.',
          responsibilitiesJson: [
            'Architect low-latency WebSocket streaming relays and rate-limit-aware venue connectors.',
            'Optimize PostgreSQL + Drizzle ORM schemas, indexing, and time-series retention.',
            'Build fault-tolerant background schedulers for forecasting, grading, and alert delivery.',
            'Champion observability, automated testing, and secure-by-default API engineering.',
          ],
          requirementsJson: [
            '4+ years building production Node.js/TypeScript, Go, or Rust backend systems.',
            'Deep practical experience with PostgreSQL query tuning and relational schema design.',
            'Experience with WebSockets, event-driven workers, and third-party API resilience.',
            'Security-minded approach to authentication, RBAC, secrets, and outbound webhooks.',
          ],
          benefitsJson: [
            'Remote-first with flexible core overlap hours',
            'Meaningful equity upside in Zorted Labs',
            'Paid time off and wellness budget',
            'Top-tier cloud infrastructure and developer tooling',
          ],
          screeningQuestionsJson: [
            {
              id: 'q_scale_story',
              label: 'Describe a high-throughput or reliability bottleneck you diagnosed and resolved.',
              type: 'long_text' as const,
              required: true,
              placeholder: 'Include the metric before and after...',
            },
            {
              id: 'q_pg_exp',
              label: 'Years of hands-on PostgreSQL experience in production',
              type: 'number' as const,
              required: true,
              placeholder: '4',
            },
            {
              id: 'q_ts_prod',
              label: 'Are you comfortable shipping production TypeScript on Node.js?',
              type: 'yes_no' as const,
              required: true,
            },
          ],
          status: 'open',
          featured: true,
          applicationDeadline: '',
          headcount: 1,
          createdByEmail: 'system@zortedlabs.io',
        },
        {
          slug: 'senior-frontend-design-engineer',
          title: 'Senior Frontend Design Engineer',
          department: 'Product Engineering',
          location: 'Remote / Hybrid',
          workMode: 'remote',
          employmentType: 'full_time',
          experienceLevel: 'senior',
          compensationRange: '$95k – $140k / yr + Equity',
          summary:
            'Craft institutional-grade financial terminals, interactive data visualizations, motion choreography, and responsive React + Tailwind interfaces.',
          description:
            'We treat interface craft as a competitive moat. You will translate complex quantitative signals, orderbook depth, and research tables into calm, high-density, ultra-fast interfaces that feel effortless on both desktop terminals and mobile screens.',
          responsibilitiesJson: [
            'Design and implement modular React + TypeScript interfaces with Tailwind CSS.',
            'Build crisp interactive charts (Recharts, SVG, Canvas) and fluid Framer Motion transitions.',
            'Maintain strict dark/light design token consistency, typography hierarchy, and accessibility.',
            'Partner directly with researchers and traders to ship daily workflow refinements.',
          ],
          requirementsJson: [
            '3+ years shipping polished React, TypeScript, and Tailwind CSS applications.',
            'Strong portfolio demonstrating visual craft, layout hierarchy, and interactive data UI.',
            'Eye for micro-interactions, performance optimization, and responsive design.',
            'Bonus: prior experience with fintech, trading terminals, or charting libraries.',
          ],
          benefitsJson: [
            'Direct product ownership with zero bureaucratic drag',
            'Remote-first flexibility',
            'Design & engineering conference stipend',
            'Hardware upgrade budget',
          ],
          screeningQuestionsJson: [
            {
              id: 'q_portfolio',
              label: 'Share a link to your strongest frontend / design engineering project',
              type: 'url' as const,
              required: true,
              placeholder: 'https://...',
            },
            {
              id: 'q_ui_principle',
              label: 'What makes a high-density financial interface pleasant rather than overwhelming?',
              type: 'long_text' as const,
              required: true,
            },
          ],
          status: 'open',
          featured: false,
          applicationDeadline: '',
          headcount: 1,
          createdByEmail: 'system@zortedlabs.io',
        },
        {
          slug: 'growth-community-lead-quant',
          title: 'Growth & Quant Community Lead',
          department: 'Growth & Partnerships',
          location: 'Remote (Global)',
          workMode: 'remote',
          employmentType: 'full_time',
          experienceLevel: 'mid',
          compensationRange: '$65k – $95k / yr + Commission',
          summary:
            'Grow Qubrix Academy, university partnerships, institutional pilots, and our VIP Discord & Telegram research community.',
          description:
            'Bridge the gap between Zorted Labs researchers and active traders, educators, and partner desks worldwide. You will run transparent research roundups, onboard affiliates and universities, and turn user feedback into product priorities.',
          responsibilitiesJson: [
            'Manage Qubrix VIP Discord, Telegram announcements, and live weekly market briefings.',
            'Lead affiliate, influencer, and university research lab outreach pipelines.',
            'Produce clear educational guides and release notes with zero hype or exaggerated claims.',
            'Track conversion, retention, and community health metrics in collaboration with leadership.',
          ],
          requirementsJson: [
            '2+ years in fintech/crypto growth, developer relations, or technical community management.',
            'Clear, analytical writing style grounded in honest risk communication.',
            'Familiarity with crypto spot/perps, ETFs, and quantitative trading terminology.',
            'Self-starter comfortable owning outreach experiments end to end.',
          ],
          benefitsJson: [
            'Base salary plus uncapped partnership commission',
            'Fully remote global team',
            'VIP terminal seat and research desk access',
            'Flexible PTO and growth opportunities',
          ],
          screeningQuestionsJson: [
            {
              id: 'q_community_win',
              label: 'Share one community or partnership initiative you led and its measurable outcome.',
              type: 'long_text' as const,
              required: true,
            },
            {
              id: 'q_channel',
              label: 'Which growth channel are you strongest in?',
              type: 'select' as const,
              required: true,
              options: ['Discord / Telegram Community', 'University & B2B Partnerships', 'Content & SEO', 'Affiliates & Creators'],
            },
          ],
          status: 'open',
          featured: false,
          applicationDeadline: '',
          headcount: 1,
          createdByEmail: 'system@zortedlabs.io',
        },
      ];

      const inserted = await db.insert(jobPostings).values(defaults).onConflictDoNothing().returning();
      firstJobId = inserted[0]?.id ?? null;
    } else {
      const [first] = await db.select({ id: jobPostings.id }).from(jobPostings).limit(1);
      firstJobId = first?.id ?? null;
    }

    const [{ count: qCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(jobQuestions);

    if (qCount === 0) {
      const now = new Date();
      await db.insert(jobQuestions).values([
        {
          jobId: null,
          askerName: 'Talent Desk',
          askerEmail: 'careers@zortedlabs.io',
          questionText: 'What does the typical hiring process look like at Zorted Labs?',
          answerText:
            'Every application is reviewed directly by the hiring lead (no black-box auto-rejections). Typical flow: 1) Application Review (2–4 business days), 2) Short Intro Call (25 min), 3) Practical Work Sample or Live Technical Session tailored to the role, and 4) Final Team Conversation & Offer.',
          isPublic: true,
          status: 'answered',
          answeredByEmail: 'careers@zortedlabs.io',
          answeredAt: now,
        },
        {
          jobId: null,
          askerName: 'Talent Desk',
          askerEmail: 'careers@zortedlabs.io',
          questionText: 'Are all roles really remote and open internationally?',
          answerText:
            'Yes — most roles at Zorted Labs are 100% remote and open globally. We work asynchronously across time zones with lightweight daily syncs and prioritize clarity, ownership, and output over hours logged.',
          isPublic: true,
          status: 'answered',
          answeredByEmail: 'careers@zortedlabs.io',
          answeredAt: now,
        },
        {
          jobId: null,
          askerName: 'Talent Desk',
          askerEmail: 'careers@zortedlabs.io',
          questionText: 'How can I check my application status after submitting?',
          answerText:
            'Upon submitting your application you receive a unique reference code (QB-JOB-...). Use the "Track Application" button at the top of the Careers page with your email and reference code to check your live review stage anytime.',
          isPublic: true,
          status: 'answered',
          answeredByEmail: 'careers@zortedlabs.io',
          answeredAt: now,
        },
        {
          jobId: null,
          askerName: 'Talent Desk',
          askerEmail: 'careers@zortedlabs.io',
          questionText: 'Can I upload a resume directly, or share a portfolio link instead?',
          answerText:
            'Both are supported! You can upload a PDF, DOC, DOCX, or TXT file (up to 2 MB) directly in the application form, or provide a link to your resume, LinkedIn, GitHub, or research portfolio.',
          isPublic: true,
          status: 'answered',
          answeredByEmail: 'careers@zortedlabs.io',
          answeredAt: now,
        },
        {
          jobId: firstJobId,
          askerName: 'Talent Desk',
          askerEmail: 'careers@zortedlabs.io',
          questionText: 'Do Quant Researcher applicants need live trading track records?',
          answerText:
            'No live capital track record is required. We care far more about rigorous statistical methodology, honest walk-forward validation, clean reproducible research, and how you reason about risk and model failure modes.',
          isPublic: true,
          status: 'answered',
          answeredByEmail: 'careers@zortedlabs.io',
          answeredAt: now,
        },
      ]);
    }
    seededOnce = true;
  } catch (err) {
    console.warn('ensureJobsSeeded warning:', err);
  }
}

function mapJobRow(
  r: typeof jobPostings.$inferSelect,
  applicantCount = 0
): JobPostingDto {
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    department: r.department,
    location: r.location,
    workMode: (VALID_WORK_MODES.has(r.workMode as JobWorkMode)
      ? r.workMode
      : 'remote') as JobWorkMode,
    employmentType: (VALID_EMP_TYPES.has(r.employmentType as JobEmploymentType)
      ? r.employmentType
      : 'full_time') as JobEmploymentType,
    experienceLevel: (VALID_EXP_LEVELS.has(r.experienceLevel as JobExperienceLevel)
      ? r.experienceLevel
      : 'senior') as JobExperienceLevel,
    compensationRange: r.compensationRange,
    summary: r.summary,
    description: r.description,
    responsibilities: Array.isArray(r.responsibilitiesJson) ? r.responsibilitiesJson : [],
    requirements: Array.isArray(r.requirementsJson) ? r.requirementsJson : [],
    benefits: Array.isArray(r.benefitsJson) ? r.benefitsJson : [],
    screeningQuestions: Array.isArray(r.screeningQuestionsJson) ? r.screeningQuestionsJson : [],
    applicationFields: sanitizeApplicationFieldsConfig(r.applicationFieldsJson),
    status: (VALID_JOB_STATUSES.has(r.status as JobStatus) ? r.status : 'open') as JobStatus,
    featured: r.featured,
    applicationDeadline: r.applicationDeadline,
    headcount: r.headcount,
    applicantCount,
    createdByEmail: r.createdByEmail,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function mapEmailRow(r: typeof jobApplicationEmails.$inferSelect): JobApplicationEmailDto {
  return {
    id: r.id,
    applicationId: r.applicationId,
    jobId: r.jobId,
    recipientEmail: r.recipientEmail,
    recipientName: r.recipientName,
    templateKey: r.templateKey as JobEmailTemplateKey,
    subject: r.subject,
    bodyText: r.bodyText,
    deliveryStatus: r.deliveryStatus as 'sent' | 'logged_smtp_disabled' | 'failed' | 'manual_template',
    errorMessage: r.errorMessage,
    sentByEmail: r.sentByEmail,
    createdAt: r.createdAt.toISOString(),
  };
}

function mapApplicationRow(
  r: typeof jobApplications.$inferSelect,
  emails?: JobApplicationEmailDto[]
): JobApplicationDto {
  return {
    id: r.id,
    referenceCode: r.referenceCode,
    jobId: r.jobId,
    jobTitle: r.jobTitleSnapshot,
    fullName: r.fullName,
    email: r.email,
    phone: r.phone,
    whatsappAvailable: r.whatsappAvailable || 'yes',
    location: r.location,
    linkedinUrl: r.linkedinUrl,
    portfolioUrl: r.portfolioUrl,
    githubUrl: r.githubUrl,
    resumeUrl: r.resumeUrl,
    resumeFilename: r.resumeFilename,
    resumeMime: r.resumeMime,
    hasUploadedResume: Boolean(r.resumeDataBase64 && r.resumeDataBase64.length > 0),
    imageFilename: r.imageFilename,
    imageMime: r.imageMime,
    hasUploadedImage: Boolean(r.imageDataBase64 && r.imageDataBase64.length > 0),
    yearsExperience: r.yearsExperience,
    expectedCompensation: r.expectedCompensation,
    noticePeriod: r.noticePeriod,
    coverLetter: r.coverLetter,
    answers: r.answersJson ?? {},
    stage: (VALID_STAGES.has(r.stage as JobApplicationStage)
      ? r.stage
      : 'new') as JobApplicationStage,
    rating: r.rating ?? null,
    adminNotes: r.adminNotes,
    interviewScheduledAt: r.interviewScheduledAt,
    interviewLink: r.interviewLink,
    reviewedByEmail: r.reviewedByEmail,
    lastEmailedAt: r.lastEmailedAt ? r.lastEmailedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    emails,
  };
}

export async function listPublicJobs(): Promise<{
  jobs: JobPostingDto[];
  departments: string[];
  questions: JobQuestionDto[];
}> {
  await ensureJobsSeeded();
  const rows = await db
    .select()
    .from(jobPostings)
    .where(eq(jobPostings.status, 'open'))
    .orderBy(desc(jobPostings.featured), desc(jobPostings.createdAt));

  const counts = await db
    .select({
      jobId: jobApplications.jobId,
      count: sql<number>`count(*)::int`,
    })
    .from(jobApplications)
    .groupBy(jobApplications.jobId);
  const countMap = new Map<number, number>(counts.map((c) => [c.jobId, c.count]));
  const jobs = rows.map((r) => mapJobRow(r, countMap.get(r.id) ?? 0));
  const titleById = new Map<number, string>(jobs.map((j) => [j.id, j.title]));

  const qRows = await db
    .select({
      id: jobQuestions.id,
      jobId: jobQuestions.jobId,
      askerName: jobQuestions.askerName,
      questionText: jobQuestions.questionText,
      answerText: jobQuestions.answerText,
      isPublic: jobQuestions.isPublic,
      status: jobQuestions.status,
      answeredAt: jobQuestions.answeredAt,
      createdAt: jobQuestions.createdAt,
    })
    .from(jobQuestions)
    .where(and(eq(jobQuestions.isPublic, true), eq(jobQuestions.status, 'answered')))
    .orderBy(desc(jobQuestions.answeredAt), desc(jobQuestions.id));

  const departments = Array.from(new Set(jobs.map((j) => j.department))).sort();

  const questions: JobQuestionDto[] = qRows.map((q) => ({
    id: q.id,
    jobId: q.jobId,
    jobTitle: q.jobId ? (titleById.get(q.jobId) ?? null) : null,
    askerName: q.askerName,
    questionText: q.questionText,
    answerText: q.answerText,
    isPublic: q.isPublic,
    status: q.status as 'open' | 'answered' | 'hidden',
    answeredAt: q.answeredAt ? q.answeredAt.toISOString() : null,
    createdAt: q.createdAt.toISOString(),
  }));

  return { jobs, departments, questions };
}

export async function getPublicJobBySlug(slug: string): Promise<JobPostingDto | null> {
  await ensureJobsSeeded();
  const [row] = await db
    .select()
    .from(jobPostings)
    .where(and(eq(jobPostings.slug, slug), eq(jobPostings.status, 'open')))
    .limit(1);
  if (!row) return null;
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(jobApplications)
    .where(eq(jobApplications.jobId, row.id));
  return mapJobRow(row, count ?? 0);
}

export async function submitJobApplication(params: {
  jobId: number;
  body: Record<string, unknown>;
  appOrigin: string;
}): Promise<{
  ok: boolean;
  statusCode?: number;
  error?: string;
  application?: {
    referenceCode: string;
    jobTitle: string;
    fullName: string;
    email: string;
    stage: JobApplicationStage;
    createdAt: string;
    emailStatus: 'manual_only';
  };
}> {
  await ensureJobsSeeded();
  const [job] = await db
    .select()
    .from(jobPostings)
    .where(eq(jobPostings.id, params.jobId))
    .limit(1);
  if (!job || job.status !== 'open') {
    return {
      ok: false,
      statusCode: 404,
      error: 'This position is no longer accepting applications.',
    };
  }

  const b = params.body;
  const fullName = stripCrlf(String(b.fullName ?? '')).slice(0, 120);
  const email = stripCrlf(String(b.email ?? '')).toLowerCase().slice(0, 160);
  const phone = stripCrlf(String(b.phone ?? '')).slice(0, 40);
  const whatsappRaw = stripCrlf(String(b.whatsappAvailable ?? '')).toLowerCase();
  const whatsappAvailable =
    whatsappRaw === 'yes' || whatsappRaw === 'true'
      ? 'yes'
      : whatsappRaw === 'no' || whatsappRaw === 'false'
        ? 'no'
        : '';
  const location = stripCrlf(String(b.location ?? '')).slice(0, 120);
  const linkedinUrl = sanitizeHttpUrl(b.linkedinUrl);
  const portfolioUrl = sanitizeHttpUrl(b.portfolioUrl);
  const githubUrl = sanitizeHttpUrl(b.githubUrl);
  const resumeUrl = sanitizeHttpUrl(b.resumeUrl);
  const yearsExperience = stripCrlf(String(b.yearsExperience ?? '')).slice(0, 40);
  const expectedCompensation = stripCrlf(String(b.expectedCompensation ?? '')).slice(0, 80);
  const noticePeriod = stripCrlf(String(b.noticePeriod ?? '')).slice(0, 80);
  const coverLetter = String(b.coverLetter ?? '').trim().slice(0, 6000);

  const fieldsCfg = sanitizeApplicationFieldsConfig(job.applicationFieldsJson);

  if (fullName.length < 2) {
    return { ok: false, statusCode: 400, error: 'Please enter your full name.' };
  }
  if (!isValidEmail(email)) {
    return { ok: false, statusCode: 400, error: 'Please enter a valid email address.' };
  }
  if (phone.replace(/[^0-9]/g, '').length < 6) {
    return { ok: false, statusCode: 400, error: 'Please enter a valid contact number.' };
  }
  if (!whatsappAvailable) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Please indicate whether this contact number is available on WhatsApp (Yes or No).',
    };
  }
  if (fieldsCfg.requireLocation && location.length < 2) {
    return { ok: false, statusCode: 400, error: 'Please enter your location / timezone.' };
  }
  if (fieldsCfg.requireLinkedin && !linkedinUrl) {
    return { ok: false, statusCode: 400, error: 'Please provide your LinkedIn profile URL.' };
  }
  if (fieldsCfg.requireGithub && !githubUrl) {
    return { ok: false, statusCode: 400, error: 'Please provide your GitHub / research URL.' };
  }
  if (fieldsCfg.requirePortfolio && !portfolioUrl) {
    return { ok: false, statusCode: 400, error: 'Please provide your portfolio / website URL.' };
  }
  if (fieldsCfg.requireYearsExperience && !yearsExperience) {
    return { ok: false, statusCode: 400, error: 'Please specify your years of experience.' };
  }
  if (fieldsCfg.requireExpectedCompensation && !expectedCompensation) {
    return { ok: false, statusCode: 400, error: 'Please enter your expected compensation.' };
  }
  if (fieldsCfg.requireNoticePeriod && !noticePeriod) {
    return { ok: false, statusCode: 400, error: 'Please enter your notice period / availability.' };
  }
  if (fieldsCfg.requireCoverLetter && coverLetter.length < 10) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Please write a short cover letter (at least 10 characters).',
    };
  }

  // Optional/required resume upload (base64 encoded file)
  let resumeFilename = '';
  let resumeMime = '';
  let resumeDataBase64 = '';
  if (b.resumeFile && typeof b.resumeFile === 'object') {
    const rf = b.resumeFile as Record<string, unknown>;
    const rawName = String(rf.filename ?? '');
    const rawMime = stripCrlf(String(rf.mimeType ?? '')).toLowerCase();
    const rawData = String(rf.base64 ?? '').replace(/^data:[^;]+;base64,/, '').trim();
    if (rawData) {
      if (!VALID_RESUME_MIMES.has(rawMime)) {
        return {
          ok: false,
          statusCode: 400,
          error: 'Resume file must be PDF, DOC, DOCX, TXT, or Markdown.',
        };
      }
      const estimatedBytes = Math.floor((rawData.length * 3) / 4);
      if (estimatedBytes > MAX_RESUME_BYTES) {
        return {
          ok: false,
          statusCode: 400,
          error: 'Resume file must be 2 MB or smaller.',
        };
      }
      resumeFilename = sanitizeResumeFilename(rawName);
      resumeMime = rawMime;
      resumeDataBase64 = rawData;
    }
  }
  if (fieldsCfg.requireResume && !resumeDataBase64 && !resumeUrl) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Please upload your resume / CV file or provide a resume link.',
    };
  }

  // Image upload (mandatory by default; configurable per role)
  let imageFilename = '';
  let imageMime = '';
  let imageDataBase64 = '';
  if (fieldsCfg.showImage && b.imageFile && typeof b.imageFile === 'object') {
    const imgObj = b.imageFile as Record<string, unknown>;
    const rawName = String(imgObj.filename ?? '');
    const rawMime = stripCrlf(String(imgObj.mimeType ?? '')).toLowerCase();
    const rawData = String(imgObj.base64 ?? '').replace(/^data:[^;]+;base64,/, '').trim();
    if (rawData) {
      if (!VALID_IMAGE_MIMES.has(rawMime)) {
        return {
          ok: false,
          statusCode: 400,
          error: 'Image must be JPG, PNG, or WebP format.',
        };
      }
      const decoded = Buffer.from(rawData, 'base64');
      if (decoded.length === 0 || decoded.length > MAX_IMAGE_BYTES) {
        return {
          ok: false,
          statusCode: 400,
          error: 'Image must be 2 MB or smaller.',
        };
      }
      if (!hasValidImageMagicBytes(decoded, rawMime)) {
        return {
          ok: false,
          statusCode: 400,
          error: 'The uploaded file does not appear to be a valid JPG, PNG, or WebP image.',
        };
      }
      imageFilename = sanitizeImageFilename(rawName);
      imageMime = rawMime;
      imageDataBase64 = decoded.toString('base64');
    }
  }
  if (fieldsCfg.showImage && fieldsCfg.requireImage && !imageDataBase64) {
    return {
      ok: false,
      statusCode: 400,
      error: `Please upload a required image for "${fieldsCfg.imageLabel}" (JPG, PNG, or WebP, max 2 MB).`,
    };
  }

  // Validate screening answers against job's custom questions
  const rawAnswers = (b.answers && typeof b.answers === 'object'
    ? b.answers
    : {}) as Record<string, unknown>;
  const answers: Record<string, string> = {};
  const questions = Array.isArray(job.screeningQuestionsJson) ? job.screeningQuestionsJson : [];
  for (const q of questions) {
    const val = String(rawAnswers[q.id] ?? '').trim().slice(0, 4000);
    if (q.required && !val) {
      return {
        ok: false,
        statusCode: 400,
        error: `Please answer the required question: "${q.label}"`,
      };
    }
    if (q.type === 'url' && val && !sanitizeHttpUrl(val)) {
      return {
        ok: false,
        statusCode: 400,
        error: `Please provide a valid URL for: "${q.label}"`,
      };
    }
    if (val) answers[q.id] = q.type === 'url' ? sanitizeHttpUrl(val) : val;
  }

  const referenceCode = `QB-JOB-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;

  const [inserted] = await db
    .insert(jobApplications)
    .values({
      referenceCode,
      jobId: job.id,
      jobTitleSnapshot: job.title,
      fullName,
      email,
      phone,
      whatsappAvailable,
      location,
      linkedinUrl,
      portfolioUrl,
      githubUrl,
      resumeUrl,
      resumeFilename,
      resumeMime,
      resumeDataBase64,
      imageFilename,
      imageMime,
      imageDataBase64,
      yearsExperience,
      expectedCompensation,
      noticePeriod,
      coverLetter,
      answersJson: answers,
      stage: 'new',
    })
    .returning();

  return {
    ok: true,
    application: {
      referenceCode: inserted.referenceCode,
      jobTitle: inserted.jobTitleSnapshot,
      fullName: inserted.fullName,
      email: inserted.email,
      stage: inserted.stage as JobApplicationStage,
      createdAt: inserted.createdAt.toISOString(),
      emailStatus: 'manual_only',
    },
  };
}

export async function lookupApplicationStatus(
  referenceCode: string,
  email: string
): Promise<{
  referenceCode: string;
  jobTitle: string;
  fullName: string;
  stage: JobApplicationStage;
  interviewScheduledAt: string;
  interviewLink: string;
  createdAt: string;
  updatedAt: string;
} | null> {
  const cleanRef = stripCrlf(referenceCode).toUpperCase().slice(0, 64);
  const cleanEmail = stripCrlf(email).toLowerCase().slice(0, 160);
  if (!cleanRef || !isValidEmail(cleanEmail)) return null;

  const [row] = await db
    .select({
      referenceCode: jobApplications.referenceCode,
      jobTitleSnapshot: jobApplications.jobTitleSnapshot,
      fullName: jobApplications.fullName,
      stage: jobApplications.stage,
      interviewScheduledAt: jobApplications.interviewScheduledAt,
      interviewLink: jobApplications.interviewLink,
      createdAt: jobApplications.createdAt,
      updatedAt: jobApplications.updatedAt,
    })
    .from(jobApplications)
    .where(and(eq(jobApplications.referenceCode, cleanRef), eq(jobApplications.email, cleanEmail)))
    .limit(1);

  if (!row) return null;
  return {
    referenceCode: row.referenceCode,
    jobTitle: row.jobTitleSnapshot,
    fullName: row.fullName,
    stage: row.stage as JobApplicationStage,
    interviewScheduledAt: row.interviewScheduledAt,
    interviewLink: row.interviewLink,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function submitPublicJobQuestion(params: {
  jobId: number | null;
  askerName: string;
  askerEmail: string;
  questionText: string;
}): Promise<{ ok: boolean; statusCode?: number; error?: string; id?: number }> {
  await ensureJobsSeeded();
  const askerName = stripCrlf(params.askerName).slice(0, 100);
  const askerEmail = stripCrlf(params.askerEmail).toLowerCase().slice(0, 160);
  const questionText = params.questionText.trim().slice(0, 1200);

  if (askerName.length < 2) {
    return { ok: false, statusCode: 400, error: 'Please enter your name.' };
  }
  if (!isValidEmail(askerEmail)) {
    return { ok: false, statusCode: 400, error: 'Please enter a valid email so we can reply.' };
  }
  if (questionText.length < 8) {
    return { ok: false, statusCode: 400, error: 'Please enter a clear question (at least 8 characters).' };
  }

  let validJobId: number | null = null;
  if (params.jobId && Number.isInteger(params.jobId) && params.jobId > 0) {
    const [j] = await db
      .select({ id: jobPostings.id })
      .from(jobPostings)
      .where(eq(jobPostings.id, params.jobId))
      .limit(1);
    validJobId = j ? j.id : null;
  }

  const [created] = await db
    .insert(jobQuestions)
    .values({
      jobId: validJobId,
      askerName,
      askerEmail,
      questionText,
      isPublic: false,
      status: 'open',
    })
    .returning({ id: jobQuestions.id });

  return { ok: true, id: created.id };
}

export async function dispatchJobApplicationEmail(params: {
  applicationId: number;
  jobId: number | null;
  recipientEmail: string;
  recipientName: string;
  templateKey: JobEmailTemplateKey;
  subject: string;
  bodyText: string;
  sentByEmail: string;
  appOrigin: string;
}): Promise<{
  ok: boolean;
  deliveryStatus: 'manual_template';
  errorMessage: string;
  emailRecord: JobApplicationEmailDto;
}> {
  const cleanSubject = stripCrlf(params.subject).slice(0, 200);
  const cleanBody = params.bodyText.trim().slice(0, 12_000);
  const cleanTo = stripCrlf(params.recipientEmail).toLowerCase();

  // Manual-only safety policy: Careers never sends automatic SMTP emails.
  // Save the drafted template into history so admins can track what they copied/sent manually.
  const [saved] = await db
    .insert(jobApplicationEmails)
    .values({
      applicationId: params.applicationId,
      jobId: params.jobId,
      recipientEmail: cleanTo,
      recipientName: stripCrlf(params.recipientName).slice(0, 120),
      templateKey: params.templateKey,
      subject: cleanSubject,
      bodyText: cleanBody,
      deliveryStatus: 'manual_template',
      errorMessage: '',
      sentByEmail: params.sentByEmail,
    })
    .returning();

  await db
    .update(jobApplications)
    .set({ lastEmailedAt: new Date(), updatedAt: new Date() })
    .where(eq(jobApplications.id, params.applicationId));

  return {
    ok: true,
    deliveryStatus: 'manual_template',
    errorMessage: '',
    emailRecord: mapEmailRow(saved),
  };
}

export async function getAdminJobsOverview(): Promise<JobPortalOverviewDto> {
  await ensureJobsSeeded();
  const [jobRows, appRows, emailRows, qRows] = await Promise.all([
    db.select().from(jobPostings).orderBy(desc(jobPostings.featured), desc(jobPostings.createdAt)),
    db
      .select({
        id: jobApplications.id,
        referenceCode: jobApplications.referenceCode,
        jobId: jobApplications.jobId,
        jobTitleSnapshot: jobApplications.jobTitleSnapshot,
        fullName: jobApplications.fullName,
        email: jobApplications.email,
        phone: jobApplications.phone,
        whatsappAvailable: jobApplications.whatsappAvailable,
        location: jobApplications.location,
        linkedinUrl: jobApplications.linkedinUrl,
        portfolioUrl: jobApplications.portfolioUrl,
        githubUrl: jobApplications.githubUrl,
        resumeUrl: jobApplications.resumeUrl,
        resumeFilename: jobApplications.resumeFilename,
        resumeMime: jobApplications.resumeMime,
        hasResume: sql<boolean>`length(${jobApplications.resumeDataBase64}) > 0`,
        imageFilename: jobApplications.imageFilename,
        imageMime: jobApplications.imageMime,
        hasImage: sql<boolean>`length(${jobApplications.imageDataBase64}) > 0`,
        yearsExperience: jobApplications.yearsExperience,
        expectedCompensation: jobApplications.expectedCompensation,
        noticePeriod: jobApplications.noticePeriod,
        coverLetter: jobApplications.coverLetter,
        answersJson: jobApplications.answersJson,
        stage: jobApplications.stage,
        rating: jobApplications.rating,
        adminNotes: jobApplications.adminNotes,
        interviewScheduledAt: jobApplications.interviewScheduledAt,
        interviewLink: jobApplications.interviewLink,
        reviewedByEmail: jobApplications.reviewedByEmail,
        lastEmailedAt: jobApplications.lastEmailedAt,
        createdAt: jobApplications.createdAt,
        updatedAt: jobApplications.updatedAt,
      })
      .from(jobApplications)
      .orderBy(desc(jobApplications.createdAt)),
    db.select().from(jobApplicationEmails).orderBy(desc(jobApplicationEmails.createdAt)),
    db.select().from(jobQuestions).orderBy(desc(jobQuestions.createdAt)),
  ]);

  const countByJob = new Map<number, number>();
  for (const a of appRows) {
    countByJob.set(a.jobId, (countByJob.get(a.jobId) ?? 0) + 1);
  }
  const emailsByApp = new Map<number, JobApplicationEmailDto[]>();
  for (const e of emailRows) {
    const arr = emailsByApp.get(e.applicationId) ?? [];
    arr.push(mapEmailRow(e));
    emailsByApp.set(e.applicationId, arr);
  }
  const titleById = new Map<number, string>(jobRows.map((j) => [j.id, j.title]));

  const jobs = jobRows.map((r) => mapJobRow(r, countByJob.get(r.id) ?? 0));
  const applications: JobApplicationDto[] = appRows.map((r) => ({
    id: r.id,
    referenceCode: r.referenceCode,
    jobId: r.jobId,
    jobTitle: r.jobTitleSnapshot,
    fullName: r.fullName,
    email: r.email,
    phone: r.phone,
    whatsappAvailable: r.whatsappAvailable || 'yes',
    location: r.location,
    linkedinUrl: r.linkedinUrl,
    portfolioUrl: r.portfolioUrl,
    githubUrl: r.githubUrl,
    resumeUrl: r.resumeUrl,
    resumeFilename: r.resumeFilename,
    resumeMime: r.resumeMime,
    hasUploadedResume: Boolean(r.hasResume),
    imageFilename: r.imageFilename,
    imageMime: r.imageMime,
    hasUploadedImage: Boolean(r.hasImage),
    yearsExperience: r.yearsExperience,
    expectedCompensation: r.expectedCompensation,
    noticePeriod: r.noticePeriod,
    coverLetter: r.coverLetter,
    answers: r.answersJson ?? {},
    stage: (VALID_STAGES.has(r.stage as JobApplicationStage)
      ? r.stage
      : 'new') as JobApplicationStage,
    rating: r.rating ?? null,
    adminNotes: r.adminNotes,
    interviewScheduledAt: r.interviewScheduledAt,
    interviewLink: r.interviewLink,
    reviewedByEmail: r.reviewedByEmail,
    lastEmailedAt: r.lastEmailedAt ? r.lastEmailedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    emails: emailsByApp.get(r.id) ?? [],
  }));

  const questions: JobQuestionDto[] = qRows.map((q) => ({
    id: q.id,
    jobId: q.jobId,
    jobTitle: q.jobId ? (titleById.get(q.jobId) ?? null) : null,
    askerName: q.askerName,
    askerEmail: q.askerEmail,
    questionText: q.questionText,
    answerText: q.answerText,
    isPublic: q.isPublic,
    status: q.status as 'open' | 'answered' | 'hidden',
    answeredByEmail: q.answeredByEmail,
    answeredAt: q.answeredAt ? q.answeredAt.toISOString() : null,
    createdAt: q.createdAt.toISOString(),
  }));

  return {
    stats: {
      totalJobs: jobs.length,
      openJobs: jobs.filter((j) => j.status === 'open').length,
      totalApplications: applications.length,
      newApplications: applications.filter((a) => a.stage === 'new').length,
      shortlistedApplications: applications.filter((a) => a.stage === 'shortlisted').length,
      interviewApplications: applications.filter((a) => a.stage === 'interview').length,
      hiredApplications: applications.filter((a) => a.stage === 'hired').length,
      openQuestions: questions.filter((q) => q.status === 'open').length,
      totalQuestions: questions.length,
    },
    smtpEnabled: false,
    smtpFromEmail: '',
    jobs,
    applications,
    questions,
  };
}

export async function createOrUpdateJobPosting(params: {
  id?: number;
  body: Record<string, unknown>;
  actorEmail: string;
}): Promise<JobPostingDto> {
  const b = params.body;
  const title = stripCrlf(String(b.title ?? '')).slice(0, 140);
  if (title.length < 3) {
    throw new Error('Job title must be at least 3 characters.');
  }
  const department = stripCrlf(String(b.department ?? 'Engineering')).slice(0, 80) || 'Engineering';
  const location = stripCrlf(String(b.location ?? 'Remote (Global)')).slice(0, 100) || 'Remote (Global)';
  const workModeRaw = String(b.workMode ?? 'remote') as JobWorkMode;
  const workMode: JobWorkMode = VALID_WORK_MODES.has(workModeRaw) ? workModeRaw : 'remote';
  const empRaw = String(b.employmentType ?? 'full_time') as JobEmploymentType;
  const employmentType: JobEmploymentType = VALID_EMP_TYPES.has(empRaw) ? empRaw : 'full_time';
  const expRaw = String(b.experienceLevel ?? 'senior') as JobExperienceLevel;
  const experienceLevel: JobExperienceLevel = VALID_EXP_LEVELS.has(expRaw) ? expRaw : 'senior';
  const statusRaw = String(b.status ?? 'open') as JobStatus;
  const status: JobStatus = VALID_JOB_STATUSES.has(statusRaw) ? statusRaw : 'open';
  const compensationRange = stripCrlf(String(b.compensationRange ?? '')).slice(0, 120);
  const summary = stripCrlf(String(b.summary ?? '')).slice(0, 420);
  const description = String(b.description ?? '').trim().slice(0, 8000);
  const responsibilitiesJson = sanitizeStringArray(b.responsibilities, 25, 280);
  const requirementsJson = sanitizeStringArray(b.requirements, 25, 280);
  const benefitsJson = sanitizeStringArray(b.benefits, 20, 220);
  const screeningQuestionsJson = sanitizeScreeningQuestions(b.screeningQuestions);
  const applicationFieldsJson = sanitizeApplicationFieldsConfig(b.applicationFields);
  const featured = Boolean(b.featured);
  const applicationDeadline = stripCrlf(String(b.applicationDeadline ?? '')).slice(0, 40);
  const headcount = Math.max(1, Math.min(100, Math.round(Number(b.headcount) || 1)));

  if (params.id) {
    const [updated] = await db
      .update(jobPostings)
      .set({
        title,
        department,
        location,
        workMode,
        employmentType,
        experienceLevel,
        compensationRange,
        summary,
        description,
        responsibilitiesJson,
        requirementsJson,
        benefitsJson,
        screeningQuestionsJson,
        applicationFieldsJson,
        status,
        featured,
        applicationDeadline,
        headcount,
        updatedAt: new Date(),
      })
      .where(eq(jobPostings.id, params.id))
      .returning();
    if (!updated) throw new Error('Job posting not found.');
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(jobApplications)
      .where(eq(jobApplications.jobId, updated.id));
    return mapJobRow(updated, count ?? 0);
  }

  let slug = slugifyTitle(String(b.slug || title));
  const [existingSlug] = await db
    .select({ id: jobPostings.id })
    .from(jobPostings)
    .where(eq(jobPostings.slug, slug))
    .limit(1);
  if (existingSlug) {
    slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
  }

  const [created] = await db
    .insert(jobPostings)
    .values({
      slug,
      title,
      department,
      location,
      workMode,
      employmentType,
      experienceLevel,
      compensationRange,
      summary,
      description,
      responsibilitiesJson,
      requirementsJson,
      benefitsJson,
      screeningQuestionsJson,
      applicationFieldsJson,
      status,
      featured,
      applicationDeadline,
      headcount,
      createdByEmail: params.actorEmail,
    })
    .returning();
  return mapJobRow(created, 0);
}

export async function deleteJobPosting(id: number): Promise<boolean> {
  const deleted = await db
    .delete(jobPostings)
    .where(eq(jobPostings.id, id))
    .returning({ id: jobPostings.id });
  return deleted.length > 0;
}

export async function getApplicationWithEmails(id: number): Promise<JobApplicationDto | null> {
  const [appRow] = await db
    .select()
    .from(jobApplications)
    .where(eq(jobApplications.id, id))
    .limit(1);
  if (!appRow) return null;
  const emailRows = await db
    .select()
    .from(jobApplicationEmails)
    .where(eq(jobApplicationEmails.applicationId, id))
    .orderBy(desc(jobApplicationEmails.createdAt));
  return mapApplicationRow(appRow, emailRows.map(mapEmailRow));
}

export async function getApplicationResumeBinary(id: number): Promise<{
  filename: string;
  mimeType: string;
  buffer: Buffer;
} | null> {
  const [row] = await db
    .select({
      filename: jobApplications.resumeFilename,
      mime: jobApplications.resumeMime,
      data: jobApplications.resumeDataBase64,
    })
    .from(jobApplications)
    .where(eq(jobApplications.id, id))
    .limit(1);
  if (!row || !row.data) return null;
  const mimeType = VALID_RESUME_MIMES.has(row.mime) ? row.mime : 'application/octet-stream';
  return {
    filename: sanitizeResumeFilename(row.filename || 'resume.pdf'),
    mimeType,
    buffer: Buffer.from(row.data, 'base64'),
  };
}

export async function getApplicationImageBinary(id: number): Promise<{
  filename: string;
  mimeType: string;
  buffer: Buffer;
} | null> {
  const [row] = await db
    .select({
      filename: jobApplications.imageFilename,
      mime: jobApplications.imageMime,
      data: jobApplications.imageDataBase64,
    })
    .from(jobApplications)
    .where(eq(jobApplications.id, id))
    .limit(1);
  if (!row || !row.data) return null;
  const mimeType = VALID_IMAGE_MIMES.has(row.mime) ? row.mime : 'application/octet-stream';
  return {
    filename: sanitizeImageFilename(row.filename || 'applicant-photo.jpg'),
    mimeType,
    buffer: Buffer.from(row.data, 'base64'),
  };
}

export async function updateApplicationReview(params: {
  id: number;
  body: Record<string, unknown>;
  actorEmail: string;
}): Promise<JobApplicationDto | null> {
  const b = params.body;
  const updates: Partial<typeof jobApplications.$inferInsert> = {
    reviewedByEmail: params.actorEmail,
    updatedAt: new Date(),
  };
  if (b.stage !== undefined) {
    const stageCandidate = String(b.stage) as JobApplicationStage;
    if (VALID_STAGES.has(stageCandidate)) updates.stage = stageCandidate;
  }
  if (b.rating !== undefined) {
    if (b.rating === null || b.rating === '') updates.rating = null;
    else {
      const r = Math.round(Number(b.rating));
      if (Number.isFinite(r) && r >= 1 && r <= 5) updates.rating = r;
    }
  }
  if (b.adminNotes !== undefined) {
    updates.adminNotes = String(b.adminNotes ?? '').slice(0, 5000);
  }
  if (b.interviewScheduledAt !== undefined) {
    updates.interviewScheduledAt = stripCrlf(String(b.interviewScheduledAt ?? '')).slice(0, 120);
  }
  if (b.interviewLink !== undefined) {
    const rawLink = String(b.interviewLink ?? '').trim();
    updates.interviewLink = rawLink ? sanitizeHttpUrl(rawLink) : '';
  }

  const [updated] = await db
    .update(jobApplications)
    .set(updates)
    .where(eq(jobApplications.id, params.id))
    .returning();
  if (!updated) return null;
  return getApplicationWithEmails(updated.id);
}

export async function deleteApplication(id: number): Promise<boolean> {
  const deleted = await db
    .delete(jobApplications)
    .where(eq(jobApplications.id, id))
    .returning({ id: jobApplications.id });
  return deleted.length > 0;
}

export async function sendApplicantEmailByAdmin(params: {
  applicationId: number;
  templateKey: JobEmailTemplateKey;
  subject: string;
  bodyText: string;
  actorEmail: string;
  appOrigin: string;
}): Promise<{
  ok: boolean;
  statusCode?: number;
  error?: string;
  deliveryStatus?: 'manual_template';
  emailRecord?: JobApplicationEmailDto;
}> {
  const [appRow] = await db
    .select()
    .from(jobApplications)
    .where(eq(jobApplications.id, params.applicationId))
    .limit(1);
  if (!appRow) {
    return { ok: false, statusCode: 404, error: 'Application not found.' };
  }
  const vars = {
    name: appRow.fullName,
    role: appRow.jobTitleSnapshot,
    referenceCode: appRow.referenceCode,
    interviewTime: appRow.interviewScheduledAt || 'To be confirmed',
    interviewLink: appRow.interviewLink || 'To be shared shortly',
  };
  const subject = interpolateTemplate(params.subject, vars);
  const bodyText = interpolateTemplate(params.bodyText, vars);
  if (!subject.trim() || !bodyText.trim()) {
    return { ok: false, statusCode: 400, error: 'Subject and message body are required.' };
  }
  const res = await dispatchJobApplicationEmail({
    applicationId: appRow.id,
    jobId: appRow.jobId,
    recipientEmail: appRow.email,
    recipientName: appRow.fullName,
    templateKey: params.templateKey,
    subject,
    bodyText,
    sentByEmail: params.actorEmail,
    appOrigin: params.appOrigin,
  });
  return {
    ok: true,
    deliveryStatus: res.deliveryStatus,
    error: res.errorMessage || undefined,
    emailRecord: res.emailRecord,
  };
}

export async function answerJobQuestionByAdmin(params: {
  id: number;
  answerText: string;
  isPublic: boolean;
  status: 'open' | 'answered' | 'hidden';
  sendEmailReply: boolean;
  actorEmail: string;
  appOrigin: string;
}): Promise<{
  ok: boolean;
  question?: JobQuestionDto;
  emailDispatched?: boolean;
  emailError?: string;
}> {
  const [existing] = await db
    .select()
    .from(jobQuestions)
    .where(eq(jobQuestions.id, params.id))
    .limit(1);
  if (!existing) return { ok: false };

  const cleanAnswer = params.answerText.trim().slice(0, 4000);
  const nextStatus: 'open' | 'answered' | 'hidden' =
    params.status === 'hidden'
      ? 'hidden'
      : cleanAnswer.length > 0
        ? 'answered'
        : params.status;

  const [updated] = await db
    .update(jobQuestions)
    .set({
      answerText: cleanAnswer,
      isPublic: nextStatus === 'answered' ? Boolean(params.isPublic) : false,
      status: nextStatus,
      answeredByEmail: cleanAnswer ? params.actorEmail : existing.answeredByEmail,
      answeredAt: cleanAnswer ? new Date() : existing.answeredAt,
    })
    .where(eq(jobQuestions.id, params.id))
    .returning();

  // Manual-only safety policy: Q&A replies are saved without sending automatic SMTP mail.
  const emailDispatched = false;
  const emailError: string | undefined = undefined;

  let jobTitle: string | null = null;
  if (updated.jobId) {
    const [j] = await db
      .select({ title: jobPostings.title })
      .from(jobPostings)
      .where(eq(jobPostings.id, updated.jobId))
      .limit(1);
    jobTitle = j?.title ?? null;
  }

  return {
    ok: true,
    emailDispatched,
    emailError,
    question: {
      id: updated.id,
      jobId: updated.jobId,
      jobTitle,
      askerName: updated.askerName,
      askerEmail: updated.askerEmail,
      questionText: updated.questionText,
      answerText: updated.answerText,
      isPublic: updated.isPublic,
      status: updated.status as 'open' | 'answered' | 'hidden',
      answeredByEmail: updated.answeredByEmail,
      answeredAt: updated.answeredAt ? updated.answeredAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
    },
  };
}

export async function deleteJobQuestion(id: number): Promise<boolean> {
  const deleted = await db
    .delete(jobQuestions)
    .where(eq(jobQuestions.id, id))
    .returning({ id: jobQuestions.id });
  return deleted.length > 0;
}

export async function exportApplicationsCsv(jobIdFilter?: number): Promise<string> {
  const rows = jobIdFilter
    ? await db
        .select()
        .from(jobApplications)
        .where(eq(jobApplications.jobId, jobIdFilter))
        .orderBy(desc(jobApplications.createdAt))
    : await db.select().from(jobApplications).orderBy(desc(jobApplications.createdAt));

  const header = [
    'Reference Code',
    'Role',
    'Full Name',
    'Email',
    'Phone',
    'Location',
    'Stage',
    'Rating',
    'Experience',
    'Expected Compensation',
    'Notice Period',
    'LinkedIn',
    'GitHub',
    'Portfolio',
    'Resume URL',
    'Resume File',
    'Interview Time',
    'Interview Link',
    'Admin Notes',
    'Submitted At',
  ];
  const lines = [header.map(sanitizeCsvCell).join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.referenceCode,
        r.jobTitleSnapshot,
        r.fullName,
        r.email,
        r.phone,
        r.location,
        r.stage,
        r.rating ?? '',
        r.yearsExperience,
        r.expectedCompensation,
        r.noticePeriod,
        r.linkedinUrl,
        r.githubUrl,
        r.portfolioUrl,
        r.resumeUrl,
        r.resumeFilename,
        r.interviewScheduledAt,
        r.interviewLink,
        r.adminNotes,
        r.createdAt.toISOString(),
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
  }
  return lines.join('\r\n');
}
