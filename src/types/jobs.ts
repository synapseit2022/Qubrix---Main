export type JobWorkMode = 'remote' | 'hybrid' | 'onsite';
export type JobEmploymentType = 'full_time' | 'part_time' | 'contract' | 'internship';
export type JobExperienceLevel = 'entry' | 'mid' | 'senior' | 'lead';
export type JobStatus = 'open' | 'draft' | 'paused' | 'closed';

export type JobQuestionType = 'short_text' | 'long_text' | 'yes_no' | 'select' | 'number' | 'url';

export interface JobScreeningQuestion {
  id: string;
  label: string;
  type: JobQuestionType;
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export interface JobApplicationFieldsConfig {
  requirePhone: boolean;
  showImage: boolean;
  requireImage: boolean;
  imageLabel: string;
  imageHelper: string;
  requireResume: boolean;
  requireLocation: boolean;
  requireLinkedin: boolean;
  requireGithub: boolean;
  requirePortfolio: boolean;
  requireYearsExperience: boolean;
  requireExpectedCompensation: boolean;
  requireNoticePeriod: boolean;
  requireCoverLetter: boolean;
}

export const DEFAULT_JOB_APPLICATION_FIELDS: JobApplicationFieldsConfig = {
  requirePhone: true,
  showImage: true,
  requireImage: true,
  imageLabel: 'Profile / Applicant Photo',
  imageHelper: 'Upload a clear portrait or photo (JPG, PNG, or WebP, max 2 MB).',
  requireResume: false,
  requireLocation: false,
  requireLinkedin: false,
  requireGithub: false,
  requirePortfolio: false,
  requireYearsExperience: false,
  requireExpectedCompensation: false,
  requireNoticePeriod: false,
  requireCoverLetter: false,
};

export interface JobPostingDto {
  id: number;
  slug: string;
  title: string;
  department: string;
  location: string;
  workMode: JobWorkMode;
  employmentType: JobEmploymentType;
  experienceLevel: JobExperienceLevel;
  compensationRange: string;
  summary: string;
  description: string;
  responsibilities: string[];
  requirements: string[];
  benefits: string[];
  screeningQuestions: JobScreeningQuestion[];
  applicationFields: JobApplicationFieldsConfig;
  status: JobStatus;
  featured: boolean;
  applicationDeadline: string;
  headcount: number;
  applicantCount: number;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export type JobApplicationStage =
  | 'new'
  | 'reviewing'
  | 'shortlisted'
  | 'interview'
  | 'offer'
  | 'hired'
  | 'rejected'
  | 'withdrawn';

export type JobEmailTemplateKey =
  | 'ack'
  | 'shortlisted'
  | 'interview'
  | 'offer'
  | 'rejected'
  | 'custom'
  | 'question_reply';

export interface JobApplicationEmailDto {
  id: number;
  applicationId: number;
  jobId: number | null;
  recipientEmail: string;
  recipientName: string;
  templateKey: JobEmailTemplateKey;
  subject: string;
  bodyText: string;
  deliveryStatus: 'sent' | 'logged_smtp_disabled' | 'failed' | 'manual_template';
  errorMessage: string;
  sentByEmail: string;
  createdAt: string;
}

export interface JobApplicationDto {
  id: number;
  referenceCode: string;
  jobId: number;
  jobTitle: string;
  fullName: string;
  email: string;
  phone: string;
  whatsappAvailable: string;
  location: string;
  linkedinUrl: string;
  portfolioUrl: string;
  githubUrl: string;
  resumeUrl: string;
  resumeFilename: string;
  resumeMime: string;
  hasUploadedResume: boolean;
  imageFilename: string;
  imageMime: string;
  hasUploadedImage: boolean;
  yearsExperience: string;
  expectedCompensation: string;
  noticePeriod: string;
  coverLetter: string;
  answers: Record<string, string>;
  stage: JobApplicationStage;
  rating: number | null;
  adminNotes: string;
  interviewScheduledAt: string;
  interviewLink: string;
  reviewedByEmail: string;
  lastEmailedAt: string | null;
  createdAt: string;
  updatedAt: string;
  emails?: JobApplicationEmailDto[];
}

export interface JobQuestionDto {
  id: number;
  jobId: number | null;
  jobTitle: string | null;
  askerName: string;
  askerEmail?: string;
  questionText: string;
  answerText: string;
  isPublic: boolean;
  status: 'open' | 'answered' | 'hidden';
  answeredByEmail?: string;
  answeredAt: string | null;
  createdAt: string;
}

export interface JobPortalOverviewDto {
  stats: {
    totalJobs: number;
    openJobs: number;
    totalApplications: number;
    newApplications: number;
    shortlistedApplications: number;
    interviewApplications: number;
    hiredApplications: number;
    openQuestions: number;
    totalQuestions: number;
  };
  smtpEnabled: boolean;
  smtpFromEmail: string;
  jobs: JobPostingDto[];
  applications: JobApplicationDto[];
  questions: JobQuestionDto[];
}

export const JOB_STAGE_META: Record<
  JobApplicationStage,
  { label: string; colorClass: string; order: number }
> = {
  new: {
    label: 'New',
    colorClass: 'border-sky-500/35 bg-sky-500/10 text-sky-300',
    order: 0,
  },
  reviewing: {
    label: 'Reviewing',
    colorClass: 'border-indigo-500/35 bg-indigo-500/10 text-indigo-300',
    order: 1,
  },
  shortlisted: {
    label: 'Shortlisted',
    colorClass: 'border-cyan-500/35 bg-cyan-500/10 text-cyan-300',
    order: 2,
  },
  interview: {
    label: 'Interview',
    colorClass: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
    order: 3,
  },
  offer: {
    label: 'Offer Sent',
    colorClass: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
    order: 4,
  },
  hired: {
    label: 'Hired',
    colorClass: 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200',
    order: 5,
  },
  rejected: {
    label: 'Not Selected',
    colorClass: 'border-rose-500/35 bg-rose-500/10 text-rose-300',
    order: 6,
  },
  withdrawn: {
    label: 'Withdrawn',
    colorClass: 'border-slate-500/35 bg-slate-500/10 text-slate-300',
    order: 7,
  },
};

export const WORK_MODE_LABELS: Record<JobWorkMode, string> = {
  remote: 'Remote',
  hybrid: 'Hybrid',
  onsite: 'On-Site',
};

export const EMPLOYMENT_TYPE_LABELS: Record<JobEmploymentType, string> = {
  full_time: 'Full-Time',
  part_time: 'Part-Time',
  contract: 'Contract',
  internship: 'Internship',
};

export const EXPERIENCE_LEVEL_LABELS: Record<JobExperienceLevel, string> = {
  entry: 'Entry Level',
  mid: 'Mid Level',
  senior: 'Senior',
  lead: 'Lead / Principal',
};

export const JOB_EMAIL_TEMPLATES: Record<
  Exclude<JobEmailTemplateKey, 'question_reply'>,
  { label: string; subject: string; bodyText: string }
> = {
  ack: {
    label: 'Application Received',
    subject: 'Application Received — {{role}} at Zorted Labs ({{referenceCode}})',
    bodyText:
      'Hello {{name}},\n\nThank you for applying for the {{role}} position at Zorted Labs (Qubrix). Your application has been received and logged under reference {{referenceCode}}.\n\nOur hiring desk reviews every submission carefully. You can check your application status anytime on our Careers page using your email and reference code.\n\nBest regards,\nZorted Labs Talent Team',
  },
  shortlisted: {
    label: 'Shortlisted',
    subject: 'Update on Your {{role}} Application — Shortlisted ({{referenceCode}})',
    bodyText:
      'Hello {{name}},\n\nGreat news — after reviewing your application for {{role}}, we have shortlisted your profile for the next stage.\n\nWe will follow up shortly with interview availability and next steps. Feel free to reply directly to this email if you have any questions or updates to share.\n\nBest regards,\nZorted Labs Talent Team',
  },
  interview: {
    label: 'Interview Invitation',
    subject: 'Interview Invitation — {{role}} at Zorted Labs',
    bodyText:
      'Hello {{name}},\n\nWe would love to invite you to an interview for the {{role}} position at Zorted Labs.\n\nProposed Schedule: {{interviewTime}}\nMeeting Link: {{interviewLink}}\n\nPlease reply to confirm this time works for you or suggest two alternatives.\n\nLooking forward to speaking with you,\nZorted Labs Talent Team',
  },
  offer: {
    label: 'Job Offer',
    subject: 'Offer Update — {{role}} at Zorted Labs',
    bodyText:
      'Hello {{name}},\n\nWe are excited to extend an offer to join Zorted Labs as {{role}}! Our team was deeply impressed by your background and problem-solving approach.\n\nOur hiring desk will follow up with the formal offer letter, onboarding timeline, and compensation details. Please reply if you would like to schedule a quick call to walk through everything.\n\nWelcome closer to the team,\nZorted Labs Talent Team',
  },
  rejected: {
    label: 'Regret / Decline',
    subject: 'Thank You for Applying — {{role}} at Zorted Labs',
    bodyText:
      'Hello {{name}},\n\nThank you for taking the time to apply for the {{role}} role at Zorted Labs and for sharing your work with us.\n\nAfter careful review, we will not be moving forward with your application for this particular opening at this time. We encourage you to stay connected and apply again as new roles open on our Careers page.\n\nWishing you all the best,\nZorted Labs Talent Team',
  },
  custom: {
    label: 'Custom Message',
    subject: 'Message from Zorted Labs regarding {{role}} ({{referenceCode}})',
    bodyText:
      'Hello {{name}},\n\nWe are reaching out regarding your application for {{role}} ({{referenceCode}}).\n\n[Write your message here]\n\nBest regards,\nZorted Labs Talent Team',
  },
};
