export type EmailThemePreset = 'obsidian' | 'executive' | 'emerald' | 'royal';
export type EmailHeaderStyle = 'band' | 'minimal' | 'hero';
export type EmailTemplateCategory =
  | 'invitation'
  | 'brochure'
  | 'marketing'
  | 'retention'
  | 'product'
  | 'partnership'
  | 'official';

export interface EmailDesignConfigDto {
  themePreset: EmailThemePreset;
  brandName: string;
  brandTagline: string;
  logoText: string;
  accentColor: string;
  headerStyle: EmailHeaderStyle;
  defaultCtaLabel: string;
  footerText: string;
  companyAddress: string;
  supportEmail: string;
  websiteUrl: string;
  telegramUrl: string;
  includeRiskDisclaimer: boolean;
  includeUnsubscribe: boolean;
  updatedAt: string;
}

export interface EmailTemplateDto {
  id: number | string;
  slug: string;
  name: string;
  category: EmailTemplateCategory;
  description: string;
  subject: string;
  preheader: string;
  bodyText: string;
  highlights: string[];
  ctaLabel: string;
  ctaPath: string;
  themeOverride: EmailThemePreset | null;
  attachQubrixPdf: boolean;
  isBuiltin: boolean;
  isActive: boolean;
  usageCount: number;
  updatedAt: string;
}

export interface MarketingContactDto {
  id: number;
  email: string;
  name: string;
  company: string;
  source: string;
  tags: string[];
  status: 'subscribed' | 'unsubscribed';
  notes: string;
  lastEmailedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MarketingSequenceStepDto {
  stepOrder: number;
  delayDays: number;
  templateSlug: string;
  subjectOverride?: string;
}

export interface MarketingSequenceDto {
  id: number;
  name: string;
  description: string;
  targetTag: string;
  isActive: boolean;
  steps: MarketingSequenceStepDto[];
  enrolledCount: number;
  sentCount: number;
  lastRunAt: string | null;
  updatedAt: string;
}

export interface MailMarketingStatsDto {
  totalContacts: number;
  subscribedContacts: number;
  unsubscribedContacts: number;
  totalMembersOptIn: number;
  totalCampaigns: number;
  totalEmailsSent: number;
  totalEmailsFailed: number;
  deliveryRatePct: number;
  savedTemplatesCount: number;
  activeSequencesCount: number;
  availableTags: Array<{ tag: string; count: number }>;
}

export type ExtendedMailAudience =
  | 'all'
  | 'active'
  | 'free'
  | 'pro'
  | 'vip'
  | 'apptesters'
  | 'admins'
  | 'custom'
  | 'direct'
  | 'leads_all'
  | `leads_tag:${string}`
  | `package:${string}`;
