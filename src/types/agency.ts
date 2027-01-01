export type AgencyPartnershipMode = 'affiliate' | 'license_key' | 'white_label' | 'hybrid';
export type AgencyApprovalStatus = 'pending_review' | 'approved' | 'rejected' | 'suspended';
export type AgencyOfferMode = 'offer_a_gross' | 'offer_b_net' | 'offer_c_hybrid' | 'offer_d_tiered';

export interface AgencyWhiteLabelConfigDto {
  enabled: boolean;
  slug: string;
  brandName: string;
  tagline: string;
  logoUrl: string;
  accentColor: string;
  supportEmail: string;
  ctaLabel: string;
  hideParentBranding: boolean;
  referralCode: string;
}

export interface AgencyLicenseKeyDto {
  id: number;
  agencyId: number;
  keyCode: string;
  packageSlug: 'pro' | 'vip';
  durationDays: number;
  maxUses: number;
  usedCount: number;
  resalePriceUsd: number;
  customerNote: string;
  status: 'active' | 'exhausted' | 'revoked';
  expiresAt: string | null;
  createdAt: string;
}

export interface AgencyLicenseRedemptionDto {
  id: number;
  licenseKeyId: number;
  keyCode?: string;
  userEmailMasked: string;
  packageSlug: 'pro' | 'vip';
  listValueUsd: number;
  resalePriceUsd: number;
  commissionEarnedUsd: number;
  redeemedAt: string;
}

export interface AgencyCampaignLinkDto {
  id: number;
  agencyId: number;
  slug: string;
  label: string;
  channel: string;
  utmCampaign: string;
  clicks: number;
  signups: number;
  conversions: number;
  isActive: boolean;
  createdAt: string;
}

export interface AgencyPayoutRequestDto {
  id: number;
  agencyId: number;
  agencyName?: string;
  amountUsd: number;
  payoutMethod: 'usdc' | 'bank' | 'wise';
  payoutAddress: string;
  note: string;
  status: 'requested' | 'approved' | 'paid' | 'rejected';
  txReference: string;
  adminNote: string;
  processedByEmail: string;
  processedAt: string | null;
  createdAt: string;
}

export interface AgencyCustomerAttributionDto {
  id: number;
  labelMasked: string;
  packageSlug: string;
  source: 'referral' | 'license_key' | 'coupon' | 'crm';
  grossSalesUsd: number;
  commissionEarnedUsd: number;
  joinedAt: string;
}

export interface AgencyPortalAccountDto {
  id: number;
  name: string;
  contactName: string;
  contactEmail: string;
  websiteUrl: string;
  marketingChannels: string;
  partnershipMode: AgencyPartnershipMode;
  allowedModes: AgencyPartnershipMode[];
  offerType: AgencyOfferMode;
  requestedCommissionPct: number;
  requestedRetainerUsd: number;
  requestedLicensePriceUsd: number;
  requestedTermsNote: string;
  fixedCommissionPct: number;
  wholesaleDiscountPct: number;
  baseRetainerUsd: number;
  tailMonths: number;
  referralCode: string;
  couponCode: string;
  payoutMethod: 'usdc' | 'bank' | 'wise';
  payoutAddress: string;
  approvalStatus: AgencyApprovalStatus;
  adminDecisionNote: string;
  licenseKeyQuota: number;
  whiteLabel: AgencyWhiteLabelConfigDto;
  clicksCount: number;
  status: 'active' | 'paused';
  createdAt: string;
  updatedAt: string;
}

export interface AgencyPortalWorkspacePayload {
  agency: AgencyPortalAccountDto;
  metrics: {
    clicksCount: number;
    attributedSignups: number;
    paidConversions: number;
    conversionRatePct: number;
    licenseKeysMinted: number;
    licenseKeysRedeemed: number;
    licenseKeyQuotaRemaining: number;
    grossAttributedSalesUsd: number;
    totalCommissionEarnedUsd: number;
    paidOutUsd: number;
    pendingWithdrawalsUsd: number;
    availableBalanceUsd: number;
  };
  licenseKeys: AgencyLicenseKeyDto[];
  redemptions: AgencyLicenseRedemptionDto[];
  campaigns: AgencyCampaignLinkDto[];
  customers: AgencyCustomerAttributionDto[];
  payoutStatements: Array<{
    id: number;
    periodMonth: string;
    attributedSignups: number;
    paidConversions: number;
    grossSalesUsd: number;
    netProfitUsd: number;
    commissionUsd: number;
    retainerUsd: number;
    totalPayoutUsd: number;
    status: 'pending' | 'approved' | 'paid';
    txReference: string;
    paidAt: string | null;
    createdAt: string;
  }>;
  payoutRequests: AgencyPayoutRequestDto[];
}
