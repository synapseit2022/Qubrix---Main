export type AgencyOfferType =
  | 'offer_a_gross'
  | 'offer_b_net'
  | 'offer_c_hybrid'
  | 'offer_d_tiered';

import type {
  AgencyApprovalStatus,
  AgencyPartnershipMode,
  AgencyPayoutRequestDto,
} from './agency.ts';

export type { AgencyPayoutRequestDto };

export interface MarketingAgencyDto {
  id: number;
  name: string;
  contactName: string;
  contactEmail: string;
  websiteUrl?: string;
  marketingChannels?: string;
  partnershipMode: AgencyPartnershipMode;
  allowedModes: AgencyPartnershipMode[];
  offerType: AgencyOfferType;
  requestedCommissionPct: number;
  requestedRetainerUsd: number;
  requestedLicensePriceUsd: number;
  requestedTermsNote: string;
  fixedCommissionPct: number;
  wholesaleDiscountPct: number;
  commissionPct: number;
  baseRetainerUsd: number;
  tailMonths: number;
  referralCode: string;
  couponCode: string;
  payoutMethod: 'usdc' | 'bank' | 'wise';
  payoutAddress: string;
  approvalStatus: AgencyApprovalStatus;
  adminDecisionNote: string;
  licenseKeyQuota: number;
  licenseKeysUsedCount: number;
  whiteLabelEnabled: boolean;
  whiteLabelSlug: string;
  whiteLabelBrandName: string;
  clicksCount: number;
  status: 'active' | 'paused';
  notes: string;
  attributedSignups: number;
  paidConversions: number;
  grossSalesUsd: number;
  pendingPayoutUsd: number;
  hasPortalPassword: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AgencyPayoutDto {
  id: number;
  agencyId: number;
  agencyName: string;
  offerType: AgencyOfferType;
  periodMonth: string;
  attributedSignups: number;
  paidConversions: number;
  grossSalesUsd: number;
  refundsUsd: number;
  netProfitUsd: number;
  commissionUsd: number;
  retainerUsd: number;
  totalPayoutUsd: number;
  status: 'pending' | 'approved' | 'paid';
  txReference: string;
  paidAt: string | null;
  createdAt: string;
}

export type TicketCategory =
  | 'billing'
  | 'account'
  | 'bug'
  | 'feature'
  | 'university_partnership'
  | 'compliance_security'
  | 'general';
export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent';
export type TicketStatus = 'open' | 'in_progress' | 'waiting_user' | 'resolved' | 'closed';

export interface SupportTicketMessageDto {
  id: number;
  ticketId: number;
  authorUserId: number | null;
  authorEmail: string;
  authorRole: string;
  isInternalNote: boolean;
  message: string;
  createdAt: string;
}

export interface SupportDepartmentDto {
  id: number;
  slug: string;
  name: string;
  description: string;
  leadUserId: number | null;
  leadEmail: string;
  autoAssignStrategy: 'least_loaded' | 'lead_first' | 'round_robin' | 'manual';
  slaMinutes: number;
  isActive: boolean;
  sortOrder: number;
  activeEmployeeCount?: number;
  openTicketsCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface SupportRoutingRuleDto {
  id: number;
  name: string;
  departmentSlug: string;
  departmentName?: string;
  matchCategory: string;
  matchKeywords: string[];
  priorityOverride: string;
  autoAssignUserId: number | null;
  autoAssignUserEmail?: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SupportAssignableStaffDto {
  userId: number;
  email: string;
  displayName: string | null;
  role: string;
  departmentSlug: string;
  departmentName: string;
  canReceiveRoutedTickets: boolean;
  activeWorkloadCount: number;
  maxConcurrentTickets: number;
}

export interface SupportTicketDto {
  id: number;
  ticketNumber: string;
  userId: number;
  userEmail: string;
  requesterName?: string;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  departmentSlug: string;
  departmentName: string;
  routedByRule?: string;
  routingMode?: 'auto' | 'manual';
  sourceChannel?: 'portal' | 'crm' | 'chat';
  lastMessagePreview?: string;
  unreadForUser?: boolean;
  unreadForStaff?: boolean;
  assignedAgentUserId: number | null;
  assignedAgentEmail: string;
  assignedAgentName?: string | null;
  firstRespondedAt: string | null;
  resolvedAt: string | null;
  responseMinutes: number | null;
  resolutionMinutes: number | null;
  createdAt: string;
  updatedAt: string;
  messages: SupportTicketMessageDto[];
}

export interface AgentPerformanceMetricDto {
  agentUserId: number | null;
  agentEmail: string;
  agentName: string;
  role: string;
  avgResponseMinutes: number;
  avgResolutionHours: number;
  resolvedTickets: number;
  resolvedNotes: number;
  totalResolved: number;
  activeOpenTickets: number;
  activeInProgressTickets: number;
  activeWorkloadCount: number;
  slaWithin2hPct: number;
}

export interface TeamPerformanceDto {
  window: '7d' | '30d' | 'all';
  summary: {
    totalAgents: number;
    avgFirstResponseMinutes: number;
    avgResolutionHours: number;
    totalResolvedItems: number;
    totalActiveWorkload: number;
    slaCompliancePct: number;
  };
  agents: AgentPerformanceMetricDto[];
  categoryBreakdown: Array<{
    category: string;
    openCount: number;
    resolvedCount: number;
    avgResponseMinutes: number;
  }>;
}

export interface BillingLedgerRecordDto {
  id: number;
  invoiceNumber: string;
  userId: number;
  userEmail: string;
  userDisplayName: string | null;
  packageSlug: string;
  billingCycle: string;
  paymentMethod: string;
  paymentChannel?: string;
  network?: string;
  senderWalletOrPayer?: string;
  proofNote?: string;
  rejectionReason?: string;
  amountUsd: number;
  txOrSessionRef: string;
  status: 'pending' | 'completed' | 'failed' | 'refunded' | 'void';
  couponCode: string;
  agencyId: number | null;
  agencyName: string | null;
  refundReason: string;
  refundedAt: string | null;
  grantedUntil: string | null;
  authorizedByName: string;
  authorizedByTitle: string;
  authorizedByDepartment: string;
  authorizedByEmail: string;
  authorizedByEmployeeCode: string;
  authorizedSignatureDataUrl: string;
  authorizedAt: string | null;
  createdAt: string;
}

export interface PaymentRailOptionDto {
  id: string;
  category: 'crypto' | 'manual' | 'card';
  label: string;
  assetOrMethod: string;
  network: string;
  destination: string;
  accountName?: string;
  routingOrSwift?: string;
  referenceLabel: string;
  referenceHint: string;
  autoVerifySupported: boolean;
  instructions: string;
  configured: boolean;
  enabled?: boolean;
  isCustom?: boolean;
  isPlaceholderSample?: boolean;
  source?: 'admin' | 'env' | 'sample';
}

import type { ConfiguredPaymentLinkDto, GatewaySwitchesDto } from './access.ts';

export interface PaymentRailsCatalogDto {
  cryptoRails: PaymentRailOptionDto[];
  manualRails: PaymentRailOptionDto[];
  manualLinks?: ConfiguredPaymentLinkDto[];
  automaticLinks?: ConfiguredPaymentLinkDto[];
  stripeEnabled: boolean;
  switches?: GatewaySwitchesDto;
}

export interface PreloginCheckoutOrderDto {
  id: number;
  orderRef: string;
  buyerEmail: string;
  buyerName: string;
  packageSlug: 'pro' | 'vip';
  billingCycle: 'monthly' | 'annual';
  paymentMode: 'crypto_auto' | 'crypto_manual' | 'manual_link' | 'manual_transfer' | 'auto_link' | 'stripe';
  paymentRailId: string;
  paymentChannel: string;
  paymentLinkUrl: string;
  txOrSessionRef: string;
  senderWalletOrPayer: string;
  proofNote: string;
  amountUsd: number;
  couponCode?: string;
  discountPct?: number;
  originalAmountUsd?: number;
  discountAmountUsd?: number;
  status: 'pending' | 'completed' | 'rejected' | 'refunded';
  issuedCouponCode: string;
  claimedByUserId: number | null;
  claimedAt: string | null;
  emailDispatchStatus: string;
  emailDispatchNote: string;
  grantedUntil: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BillingLedgerSummaryDto {
  grossVolumeUsd: number;
  netCollectedUsd: number;
  refundedUsd: number;
  pendingCount: number;
  completedCount: number;
  refundedCount: number;
  records: BillingLedgerRecordDto[];
}

export interface AnnouncementDto {
  id: number;
  title: string;
  message: string;
  type: 'banner' | 'changelog' | 'notice';
  severity: 'info' | 'success' | 'warning';
  targetAudience: 'all' | 'free' | 'pro' | 'vip' | 'staff';
  versionTag: string;
  isActive: boolean;
  dismissible: boolean;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface CrmMemberRecordDto {
  userId: number;
  email: string;
  displayName: string | null;
  role: string;
  packageSlug: string;
  isSuspended: boolean;
  tags: string[];
  adminNotes: string;
  leadSource: string;
  agencyId: number | null;
  agencyName: string | null;
  daysInactive: number;
  isAtRisk: boolean;
  dailyAiUsed: number;
  alertsCount: number;
  watchlistsCount: number;
  lastActiveAt: string;
  createdAt: string;
}

export interface CrmOverviewDto {
  funnel: {
    signedUp: number;
    activeLast7d: number;
    freeLimitExplorers: number;
    paidMembers: number;
    vipMembers: number;
    atRiskMembers: number;
  };
  members: CrmMemberRecordDto[];
}

export interface UserSessionRecordDto {
  id: number;
  userId: number;
  userEmail: string;
  userRole: string;
  deviceLabel: string;
  ipAddress: string;
  userAgent: string;
  isRevoked: boolean;
  lastSeenAt: string;
  createdAt: string;
}

export interface FeedbackItemDto {
  id: number;
  userId: number | null;
  authorEmail: string;
  authorRole: string;
  kind: 'bug' | 'feature';
  title: string;
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: 'reported' | 'under_review' | 'planned' | 'in_progress' | 'shipped' | 'declined';
  environmentInfo: string;
  upvotes: number;
  hasVoted?: boolean;
  adminResponse: string;
  createdAt: string;
  updatedAt: string;
}

export interface CmsDocumentDto {
  id: number;
  slug: 'terms' | 'privacy' | 'disclaimer' | 'faq' | 'brand';
  title: string;
  content: string;
  version: string;
  requireReaccept: boolean;
  updatedByEmail: string;
  updatedAt: string;
}

export interface RolePermissionMatrixRowDto {
  role: string;
  label: string;
  canManageTickets: boolean;
  canViewBilling: boolean;
  canIssueRefunds: boolean;
  canManageAgencies: boolean;
  canManageCrm: boolean;
  canPublishComms: boolean;
  canManageSecurity: boolean;
  updatedAt: string;
}
