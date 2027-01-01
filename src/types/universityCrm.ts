export interface UniPartnershipTierDto {
  id: number;
  slug: string;
  name: string;
  revSharePct: number;
  sponsorshipCapUsd: number;
  merchAllowanceUnits: number;
  perks: string[];
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type UniPartnerStatus = 'prospect' | 'active' | 'paused' | 'alumni';
export type UniRenewalStatus = 'current' | 'upcoming' | 'due_soon' | 'overdue' | 'renewed';

export interface UniUniversityDto {
  id: number;
  name: string;
  clubName: string;
  country: string;
  city: string;
  website: string;
  studentCount: number;
  tierSlug: string;
  tierName?: string;
  status: UniPartnerStatus;
  renewalDate: string;
  renewalStatus: UniRenewalStatus;
  accountManagerEmail: string;
  totalAttributedRevenueUsd: number;
  notes: string;
  contactsCount?: number;
  activeAgreementsCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface UniContactDto {
  id: number;
  universityId: number;
  universityName?: string;
  fullName: string;
  roleTitle: string;
  department: string;
  email: string;
  phone: string;
  socialHandle: string;
  isPrimary: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface UniApplicationDto {
  id: number;
  universityId: number | null;
  applicantName: string;
  applicantEmail: string;
  universityName: string;
  clubName: string;
  country: string;
  proposalSummary: string;
  requestedTierSlug: string;
  requestedBudgetUsd: number;
  status: 'pending' | 'under_review' | 'approved' | 'rejected';
  assignedReviewerEmail: string;
  reviewNotes: string;
  reviewedByEmail: string;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UniAgreementDto {
  id: number;
  universityId: number;
  universityName?: string;
  clubName?: string;
  applicationId: number | null;
  agreementNumber: string;
  title: string;
  tierSlug: string;
  startDate: string;
  endDate: string;
  renewalDate: string;
  revSharePct: number;
  status: 'draft' | 'sent' | 'signed' | 'expired' | 'renewed';
  signatoryName: string;
  agreementNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface UniReferralLinkDto {
  id: number;
  universityId: number;
  universityName?: string;
  code: string;
  targetUrl: string;
  label: string;
  clicksCount: number;
  signupsCount: number;
  conversionsCount: number;
  revenueAttributedUsd: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UniRevenueRewardDto {
  id: number;
  universityId: number;
  universityName?: string;
  clubName?: string;
  referralLinkId: number | null;
  periodMonth: string;
  entryType: 'revenue' | 'reward_payout' | 'bonus';
  description: string;
  grossRevenueUsd: number;
  clubRewardUsd: number;
  payoutStatus: 'pending' | 'approved' | 'paid';
  payoutRef: string;
  paidAt: string | null;
  createdAt: string;
}

export interface UniMerchItemDto {
  id: number;
  sku: string;
  itemName: string;
  category: string;
  sizeVariant: string;
  stockQty: number;
  reorderThreshold: number;
  unitCostUsd: number;
  warehouseLocation: string;
  notes: string;
  isLowStock?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UniSponsorshipBudgetDto {
  id: number;
  universityId: number;
  universityName?: string;
  fiscalTerm: string;
  category: string;
  allocatedUsd: number;
  committedUsd: number;
  spentUsd: number;
  remainingUsd: number;
  utilizationPct: number;
  status: 'active' | 'exhausted' | 'closed';
  ownerEmail: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface UniShippingRecordDto {
  id: number;
  universityId: number;
  universityName?: string;
  trackingNumber: string;
  carrier: string;
  destinationCountry: string;
  recipientName: string;
  shippingAddress: string;
  itemsSummary: string;
  merchItemId: number | null;
  merchSku?: string;
  quantity: number;
  shippingCostUsd: number;
  status: 'preparing' | 'shipped' | 'in_transit' | 'customs' | 'delivered' | 'issue';
  shippedAt: string;
  deliveredAt: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface UniCampaignDto {
  id: number;
  universityId: number;
  universityName?: string;
  name: string;
  campaignType: string;
  channel: string;
  startDate: string;
  endDate: string;
  budgetUsd: number;
  impressions: number;
  leadsCount: number;
  signupsCount: number;
  conversionsCount: number;
  conversionRatePct: number;
  status: 'planned' | 'active' | 'completed' | 'paused';
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface UniMonthlyReportMetrics {
  activeUniversities: number;
  pendingApplications: number;
  signedAgreements: number;
  dueRenewals: number;
  referralClicks: number;
  referralConversions: number;
  grossRevenueUsd: number;
  clubRewardsUsd: number;
  budgetAllocatedUsd: number;
  budgetSpentUsd: number;
  shipmentsCount: number;
  shippingCostUsd: number;
  campaignsCount: number;
  certificatesIssued: number;
  followUpsSent: number;
}

export interface UniMonthlyReportDto {
  id: number;
  periodMonth: string;
  universityId: number | null;
  universityName?: string;
  title: string;
  metrics: UniMonthlyReportMetrics;
  highlights: string;
  generatedByEmail: string;
  createdAt: string;
}

export interface UniCertificateDto {
  id: number;
  certificateNumber: string;
  universityId: number;
  universityName?: string;
  recipientName: string;
  clubName: string;
  certificateType: 'partnership' | 'ambassador' | 'achievement' | 'completion';
  tierName: string;
  issueDate: string;
  validUntil: string;
  issuedByName: string;
  verifiedHash: string;
  status: 'issued' | 'revoked';
  createdAt: string;
}

export interface UniEmailTemplateDto {
  id: number;
  slug: string;
  name: string;
  category: string;
  subjectTemplate: string;
  bodyTemplate: string;
  variablesHint: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UniFollowUpRuleDto {
  id: number;
  name: string;
  triggerType:
    | 'application_pending'
    | 'agreement_renewal'
    | 'shipping_followup'
    | 'campaign_checkin'
    | 'manual';
  delayDays: number;
  templateId: number | null;
  templateName?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UniFollowUpTaskDto {
  id: number;
  universityId: number;
  universityName?: string;
  contactId: number | null;
  contactEmail: string;
  ruleId: number | null;
  subject: string;
  bodyRendered: string;
  dueAt: string;
  status: 'scheduled' | 'sent' | 'completed' | 'skipped';
  deliveryNote: string;
  sentAt: string | null;
  triggeredByEmail: string;
  createdAt: string;
}

export interface UniCrmWorkspacePayload {
  tiers: UniPartnershipTierDto[];
  universities: UniUniversityDto[];
  contacts: UniContactDto[];
  applications: UniApplicationDto[];
  agreements: UniAgreementDto[];
  referralLinks: UniReferralLinkDto[];
  revenueRewards: UniRevenueRewardDto[];
  merchInventory: UniMerchItemDto[];
  budgets: UniSponsorshipBudgetDto[];
  shipments: UniShippingRecordDto[];
  campaigns: UniCampaignDto[];
  monthlyReports: UniMonthlyReportDto[];
  certificates: UniCertificateDto[];
  emailTemplates: UniEmailTemplateDto[];
  followUpRules: UniFollowUpRuleDto[];
  followUpTasks: UniFollowUpTaskDto[];
  liveSummary: UniMonthlyReportMetrics;
}

export function renderEmailTemplate(
  template: string,
  vars: Record<string, string | number | null | undefined>
): string {
  return String(template || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, rawKey) => {
    const val = vars[rawKey];
    return val !== undefined && val !== null ? String(val) : '';
  });
}

export function calculateBudgetSummary(
  allocatedUsd: number,
  committedUsd: number,
  spentUsd: number
): { remainingUsd: number; utilizationPct: number } {
  const allocated = Math.max(0, Number(allocatedUsd) || 0);
  const committed = Math.max(0, Number(committedUsd) || 0);
  const spent = Math.max(0, Number(spentUsd) || 0);
  const used = Math.max(spent, committed + spent > allocated ? spent : committed);
  const remainingUsd = Number(Math.max(0, allocated - spent - Math.max(0, committed - spent)).toFixed(2));
  const utilizationPct = allocated > 0 ? Number(Math.min(100, (used / allocated) * 100).toFixed(1)) : 0;
  return { remainingUsd, utilizationPct };
}

export function calculateRevShareReward(grossRevenueUsd: number, revSharePct: number): number {
  const gross = Math.max(0, Number(grossRevenueUsd) || 0);
  const pct = Math.max(0, Math.min(100, Number(revSharePct) || 0));
  return Number(((gross * pct) / 100).toFixed(2));
}

export function classifyRenewalStatus(renewalDateIso: string, nowDate = new Date()): UniRenewalStatus {
  const clean = String(renewalDateIso || '').trim();
  if (!clean) return 'current';
  const target = new Date(clean);
  if (Number.isNaN(target.getTime())) return 'current';
  const diffDays = Math.ceil((target.getTime() - nowDate.getTime()) / (24 * 60 * 60 * 1000));
  if (diffDays < 0) return 'overdue';
  if (diffDays <= 14) return 'due_soon';
  if (diffDays <= 45) return 'upcoming';
  return 'current';
}
