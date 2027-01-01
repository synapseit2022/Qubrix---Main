import crypto from 'node:crypto';
import { desc, eq, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  uniAgreements,
  uniApplications,
  uniCampaigns,
  uniCertificates,
  uniContacts,
  uniEmailTemplates,
  uniFollowUpRules,
  uniFollowUpTasks,
  uniMerchInventory,
  uniMonthlyReports,
  uniPartnershipTiers,
  uniReferralLinks,
  uniRevenueRewards,
  uniShippingRecords,
  uniSponsorshipBudgets,
  uniUniversities,
} from '../../src/db/schema.ts';
import {
  UniAgreementDto,
  UniApplicationDto,
  UniCampaignDto,
  UniCertificateDto,
  UniContactDto,
  UniCrmWorkspacePayload,
  UniEmailTemplateDto,
  UniFollowUpRuleDto,
  UniFollowUpTaskDto,
  UniMerchItemDto,
  UniMonthlyReportDto,
  UniMonthlyReportMetrics,
  UniPartnerStatus,
  UniPartnershipTierDto,
  UniReferralLinkDto,
  UniRenewalStatus,
  UniRevenueRewardDto,
  UniShippingRecordDto,
  UniSponsorshipBudgetDto,
  UniUniversityDto,
  calculateBudgetSummary,
  calculateRevShareReward,
  classifyRenewalStatus,
  renderEmailTemplate,
} from '../../src/types/universityCrm.ts';
import { recordAdminAuditLog } from './accessControlService.ts';
import { sendDirectExternalEmail } from './mailService.ts';

let uniSeedPromise: Promise<void> | null = null;

const DEFAULT_TIERS = [
  {
    slug: 'campus_starter',
    name: 'Campus Starter',
    revSharePct: 12,
    sponsorshipCapUsd: 1000,
    merchAllowanceUnits: 30,
    perksJson: ['Co-branded referral portal', 'Quarterly quant guest workshop', 'Merch starter kit (30 units)'],
    sortOrder: 1,
  },
  {
    slug: 'silver_society',
    name: 'Silver Society',
    revSharePct: 18,
    sponsorshipCapUsd: 3000,
    merchAllowanceUnits: 75,
    perksJson: ['18% recurring rev-share', 'Trading competition prize pool', 'Pro terminal seats for club officers'],
    sortOrder: 2,
  },
  {
    slug: 'gold_syndicate',
    name: 'Gold Syndicate',
    revSharePct: 25,
    sponsorshipCapUsd: 7500,
    merchAllowanceUnits: 150,
    perksJson: ['25% recurring rev-share', 'Dedicated analyst mentorship', 'International merch freight covered'],
    sortOrder: 3,
  },
  {
    slug: 'flagship_alliance',
    name: 'Flagship Alliance',
    revSharePct: 32,
    sponsorshipCapUsd: 15000,
    merchAllowanceUnits: 300,
    perksJson: ['32% rev-share + recruitment pipeline', 'Annual hackathon title sponsorship', 'VIP terminal lab access'],
    sortOrder: 4,
  },
];

const DEFAULT_TEMPLATES = [
  {
    slug: 'partner_welcome',
    name: 'Partnership Welcome & Onboarding',
    category: 'onboarding',
    subjectTemplate: 'Welcome to Qubrix University Alliance — {{university_name}} ({{club_name}})',
    bodyTemplate:
      'Hi {{contact_name}},\n\nWelcome aboard! {{club_name}} at {{university_name}} has been onboarded to our {{tier_name}} tier.\nYour club agreement and referral toolkit are now active. Next scheduled renewal review: {{renewal_date}}.\n\nBest regards,\nQubrix Partnerships Team',
    variablesHint: '{{university_name}}, {{club_name}}, {{contact_name}}, {{tier_name}}, {{renewal_date}}',
  },
  {
    slug: 'application_followup',
    name: 'Application Review Follow-Up',
    category: 'applications',
    subjectTemplate: 'Follow-Up: {{club_name}} Partnership Application at {{university_name}}',
    bodyTemplate:
      'Hi {{contact_name}},\n\nChecking in regarding the partnership application for {{club_name}} ({{university_name}}). Let us know a good time to finalize your {{tier_name}} sponsorship scope and kickoff calendar.\n\nWarmly,\nQubrix University Desk',
    variablesHint: '{{university_name}}, {{club_name}}, {{contact_name}}, {{tier_name}}',
  },
  {
    slug: 'renewal_reminder',
    name: 'Annual Partnership Renewal Notice',
    category: 'renewals',
    subjectTemplate: 'Renewal Notice: {{university_name}} · {{club_name}} ({{renewal_date}})',
    bodyTemplate:
      'Hi {{contact_name}},\n\nYour {{tier_name}} partnership agreement for {{club_name}} at {{university_name}} is approaching renewal on {{renewal_date}}.\nReply to confirm upcoming semester officers, budget request, and merchandise allocation.\n\nRegards,\nQubrix Partner Success',
    variablesHint: '{{university_name}}, {{club_name}}, {{contact_name}}, {{tier_name}}, {{renewal_date}}',
  },
  {
    slug: 'merch_dispatch',
    name: 'International Merch Shipment Dispatch',
    category: 'shipping',
    subjectTemplate: 'Merchandise Dispatched for {{club_name}} ({{university_name}})',
    bodyTemplate:
      'Hi {{contact_name}},\n\nYour club merchandise kit for {{club_name}} has been processed for international delivery.\nPlease confirm receipt once customs clears so we can mark delivery completed.\n\nBest,\nQubrix Logistics & Campus Ops',
    variablesHint: '{{university_name}}, {{club_name}}, {{contact_name}}',
  },
];

export async function ensureUniversityCrmSeeded(): Promise<void> {
  if (uniSeedPromise) return uniSeedPromise;
  uniSeedPromise = (async () => {
    try {
      for (const t of DEFAULT_TIERS) {
        await db
          .insert(uniPartnershipTiers)
          .values({ ...t, isActive: true })
          .onConflictDoNothing({ target: uniPartnershipTiers.slug });
      }
      for (const tpl of DEFAULT_TEMPLATES) {
        await db
          .insert(uniEmailTemplates)
          .values({ ...tpl, isActive: true })
          .onConflictDoNothing({ target: uniEmailTemplates.slug });
      }
      const existingRules = await db.select({ id: uniFollowUpRules.id }).from(uniFollowUpRules).limit(1);
      if (existingRules.length === 0) {
        const allTpls = await db.select().from(uniEmailTemplates);
        const bySlug = new Map(allTpls.map((t) => [t.slug, t.id]));
        await db.insert(uniFollowUpRules).values([
          {
            name: 'Pending Application 3-Day Check-In',
            triggerType: 'application_pending',
            delayDays: 3,
            templateId: bySlug.get('application_followup') ?? null,
            isActive: true,
          },
          {
            name: 'Agreement Renewal 14-Day Notice',
            triggerType: 'agreement_renewal',
            delayDays: 14,
            templateId: bySlug.get('renewal_reminder') ?? null,
            isActive: true,
          },
          {
            name: 'Merch Shipment Delivery Check-In',
            triggerType: 'shipping_followup',
            delayDays: 7,
            templateId: bySlug.get('merch_dispatch') ?? null,
            isActive: true,
          },
        ]);
      }
    } catch (err) {
      uniSeedPromise = null;
      throw err;
    }
  })();
  return uniSeedPromise;
}

export async function getUniversityCrmWorkspace(): Promise<UniCrmWorkspacePayload> {
  await ensureUniversityCrmSeeded();

  const [
    tierRows,
    uniRows,
    contactRows,
    appRows,
    agrRows,
    linkRows,
    revRows,
    merchRows,
    budgetRows,
    shipRows,
    campRows,
    reportRows,
    certRows,
    tplRows,
    ruleRows,
    taskRows,
  ] = await Promise.all([
    db.select().from(uniPartnershipTiers).orderBy(uniPartnershipTiers.sortOrder),
    db.select().from(uniUniversities).orderBy(desc(uniUniversities.updatedAt)),
    db.select().from(uniContacts).orderBy(desc(uniContacts.isPrimary), uniContacts.fullName),
    db.select().from(uniApplications).orderBy(desc(uniApplications.createdAt)),
    db.select().from(uniAgreements).orderBy(desc(uniAgreements.createdAt)),
    db.select().from(uniReferralLinks).orderBy(desc(uniReferralLinks.createdAt)),
    db.select().from(uniRevenueRewards).orderBy(desc(uniRevenueRewards.createdAt)),
    db.select().from(uniMerchInventory).orderBy(uniMerchInventory.sku),
    db.select().from(uniSponsorshipBudgets).orderBy(desc(uniSponsorshipBudgets.createdAt)),
    db.select().from(uniShippingRecords).orderBy(desc(uniShippingRecords.createdAt)),
    db.select().from(uniCampaigns).orderBy(desc(uniCampaigns.createdAt)),
    db.select().from(uniMonthlyReports).orderBy(desc(uniMonthlyReports.createdAt)).limit(40),
    db.select().from(uniCertificates).orderBy(desc(uniCertificates.createdAt)),
    db.select().from(uniEmailTemplates).orderBy(uniEmailTemplates.name),
    db.select().from(uniFollowUpRules).orderBy(uniFollowUpRules.id),
    db.select().from(uniFollowUpTasks).orderBy(desc(uniFollowUpTasks.createdAt)).limit(200),
  ]);

  const tierBySlug = new Map(tierRows.map((t) => [t.slug, t]));
  const uniById = new Map(uniRows.map((u) => [u.id, u]));
  const merchById = new Map(merchRows.map((m) => [m.id, m]));
  const tplById = new Map(tplRows.map((t) => [t.id, t]));

  const contactsPerUni = new Map<number, number>();
  for (const c of contactRows) {
    contactsPerUni.set(c.universityId, (contactsPerUni.get(c.universityId) || 0) + 1);
  }
  const activeAgrPerUni = new Map<number, number>();
  for (const a of agrRows) {
    if (a.status === 'signed' || a.status === 'renewed') {
      activeAgrPerUni.set(a.universityId, (activeAgrPerUni.get(a.universityId) || 0) + 1);
    }
  }

  const tiers: UniPartnershipTierDto[] = tierRows.map((t) => ({
    id: t.id,
    slug: t.slug,
    name: t.name,
    revSharePct: Number(t.revSharePct),
    sponsorshipCapUsd: Number(t.sponsorshipCapUsd),
    merchAllowanceUnits: t.merchAllowanceUnits,
    perks: Array.isArray(t.perksJson) ? t.perksJson : [],
    sortOrder: t.sortOrder,
    isActive: t.isActive,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  }));

  const universities: UniUniversityDto[] = uniRows.map((u) => ({
    id: u.id,
    name: u.name,
    clubName: u.clubName,
    country: u.country,
    city: u.city,
    website: u.website,
    studentCount: u.studentCount,
    tierSlug: u.tierSlug,
    tierName: tierBySlug.get(u.tierSlug)?.name || u.tierSlug,
    status: u.status as UniPartnerStatus,
    renewalDate: u.renewalDate,
    renewalStatus: (u.renewalStatus || classifyRenewalStatus(u.renewalDate)) as UniRenewalStatus,
    accountManagerEmail: u.accountManagerEmail,
    totalAttributedRevenueUsd: Number(u.totalAttributedRevenueUsd),
    notes: u.notes,
    contactsCount: contactsPerUni.get(u.id) || 0,
    activeAgreementsCount: activeAgrPerUni.get(u.id) || 0,
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
  }));

  const contacts: UniContactDto[] = contactRows.map((c) => ({
    id: c.id,
    universityId: c.universityId,
    universityName: uniById.get(c.universityId)?.name || '',
    fullName: c.fullName,
    roleTitle: c.roleTitle,
    department: c.department,
    email: c.email,
    phone: c.phone,
    socialHandle: c.socialHandle,
    isPrimary: c.isPrimary,
    notes: c.notes,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  }));

  const applications: UniApplicationDto[] = appRows.map((a) => ({
    id: a.id,
    universityId: a.universityId,
    applicantName: a.applicantName,
    applicantEmail: a.applicantEmail,
    universityName: a.universityName,
    clubName: a.clubName,
    country: a.country,
    proposalSummary: a.proposalSummary,
    requestedTierSlug: a.requestedTierSlug,
    requestedBudgetUsd: Number(a.requestedBudgetUsd),
    status: a.status as UniApplicationDto['status'],
    assignedReviewerEmail: a.assignedReviewerEmail,
    reviewNotes: a.reviewNotes,
    reviewedByEmail: a.reviewedByEmail,
    reviewedAt: a.reviewedAt ? a.reviewedAt.toISOString() : null,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  }));

  const agreements: UniAgreementDto[] = agrRows.map((a) => ({
    id: a.id,
    universityId: a.universityId,
    universityName: uniById.get(a.universityId)?.name || '',
    clubName: uniById.get(a.universityId)?.clubName || '',
    applicationId: a.applicationId,
    agreementNumber: a.agreementNumber,
    title: a.title,
    tierSlug: a.tierSlug,
    startDate: a.startDate,
    endDate: a.endDate,
    renewalDate: a.renewalDate,
    revSharePct: Number(a.revSharePct),
    status: a.status as UniAgreementDto['status'],
    signatoryName: a.signatoryName,
    agreementNotes: a.agreementNotes,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  }));

  const referralLinks: UniReferralLinkDto[] = linkRows.map((l) => ({
    id: l.id,
    universityId: l.universityId,
    universityName: uniById.get(l.universityId)?.name || '',
    code: l.code,
    targetUrl: l.targetUrl,
    label: l.label,
    clicksCount: l.clicksCount,
    signupsCount: l.signupsCount,
    conversionsCount: l.conversionsCount,
    revenueAttributedUsd: Number(l.revenueAttributedUsd),
    isActive: l.isActive,
    createdAt: l.createdAt.toISOString(),
    updatedAt: l.updatedAt.toISOString(),
  }));

  const revenueRewards: UniRevenueRewardDto[] = revRows.map((r) => ({
    id: r.id,
    universityId: r.universityId,
    universityName: uniById.get(r.universityId)?.name || '',
    clubName: uniById.get(r.universityId)?.clubName || '',
    referralLinkId: r.referralLinkId,
    periodMonth: r.periodMonth,
    entryType: r.entryType as UniRevenueRewardDto['entryType'],
    description: r.description,
    grossRevenueUsd: Number(r.grossRevenueUsd),
    clubRewardUsd: Number(r.clubRewardUsd),
    payoutStatus: r.payoutStatus as UniRevenueRewardDto['payoutStatus'],
    payoutRef: r.payoutRef,
    paidAt: r.paidAt ? r.paidAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  }));

  const merchInventory: UniMerchItemDto[] = merchRows.map((m) => ({
    id: m.id,
    sku: m.sku,
    itemName: m.itemName,
    category: m.category,
    sizeVariant: m.sizeVariant,
    stockQty: m.stockQty,
    reorderThreshold: m.reorderThreshold,
    unitCostUsd: Number(m.unitCostUsd),
    warehouseLocation: m.warehouseLocation,
    notes: m.notes,
    isLowStock: m.stockQty <= m.reorderThreshold,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  }));

  const budgets: UniSponsorshipBudgetDto[] = budgetRows.map((b) => {
    const calc = calculateBudgetSummary(b.allocatedUsd, b.committedUsd, b.spentUsd);
    return {
      id: b.id,
      universityId: b.universityId,
      universityName: uniById.get(b.universityId)?.name || '',
      fiscalTerm: b.fiscalTerm,
      category: b.category,
      allocatedUsd: Number(b.allocatedUsd),
      committedUsd: Number(b.committedUsd),
      spentUsd: Number(b.spentUsd),
      remainingUsd: calc.remainingUsd,
      utilizationPct: calc.utilizationPct,
      status: b.status as UniSponsorshipBudgetDto['status'],
      ownerEmail: b.ownerEmail,
      notes: b.notes,
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
    };
  });

  const shipments: UniShippingRecordDto[] = shipRows.map((s) => ({
    id: s.id,
    universityId: s.universityId,
    universityName: uniById.get(s.universityId)?.name || '',
    trackingNumber: s.trackingNumber,
    carrier: s.carrier,
    destinationCountry: s.destinationCountry,
    recipientName: s.recipientName,
    shippingAddress: s.shippingAddress,
    itemsSummary: s.itemsSummary,
    merchItemId: s.merchItemId,
    merchSku: s.merchItemId ? merchById.get(s.merchItemId)?.sku || '' : '',
    quantity: s.quantity,
    shippingCostUsd: Number(s.shippingCostUsd),
    status: s.status as UniShippingRecordDto['status'],
    shippedAt: s.shippedAt,
    deliveredAt: s.deliveredAt,
    notes: s.notes,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  }));

  const campaigns: UniCampaignDto[] = campRows.map((c) => ({
    id: c.id,
    universityId: c.universityId,
    universityName: uniById.get(c.universityId)?.name || '',
    name: c.name,
    campaignType: c.campaignType,
    channel: c.channel,
    startDate: c.startDate,
    endDate: c.endDate,
    budgetUsd: Number(c.budgetUsd),
    impressions: c.impressions,
    leadsCount: c.leadsCount,
    signupsCount: c.signupsCount,
    conversionsCount: c.conversionsCount,
    conversionRatePct:
      c.leadsCount > 0 ? Number(((c.conversionsCount / c.leadsCount) * 100).toFixed(1)) : 0,
    status: c.status as UniCampaignDto['status'],
    notes: c.notes,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  }));

  const monthlyReports: UniMonthlyReportDto[] = reportRows.map((r) => ({
    id: r.id,
    periodMonth: r.periodMonth,
    universityId: r.universityId,
    universityName: r.universityId ? uniById.get(r.universityId)?.name || '' : 'All Universities',
    title: r.title,
    metrics: r.summaryMetricsJson as unknown as UniMonthlyReportMetrics,
    highlights: r.highlights,
    generatedByEmail: r.generatedByEmail,
    createdAt: r.createdAt.toISOString(),
  }));

  const certificates: UniCertificateDto[] = certRows.map((c) => ({
    id: c.id,
    certificateNumber: c.certificateNumber,
    universityId: c.universityId,
    universityName: uniById.get(c.universityId)?.name || '',
    recipientName: c.recipientName,
    clubName: c.clubName,
    certificateType: c.certificateType as UniCertificateDto['certificateType'],
    tierName: c.tierName,
    issueDate: c.issueDate,
    validUntil: c.validUntil,
    issuedByName: c.issuedByName,
    verifiedHash: c.verifiedHash,
    status: c.status as UniCertificateDto['status'],
    createdAt: c.createdAt.toISOString(),
  }));

  const emailTemplates: UniEmailTemplateDto[] = tplRows.map((t) => ({
    id: t.id,
    slug: t.slug,
    name: t.name,
    category: t.category,
    subjectTemplate: t.subjectTemplate,
    bodyTemplate: t.bodyTemplate,
    variablesHint: t.variablesHint,
    isActive: t.isActive,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  }));

  const followUpRules: UniFollowUpRuleDto[] = ruleRows.map((r) => ({
    id: r.id,
    name: r.name,
    triggerType: r.triggerType as UniFollowUpRuleDto['triggerType'],
    delayDays: r.delayDays,
    templateId: r.templateId,
    templateName: r.templateId ? tplById.get(r.templateId)?.name || '' : '',
    isActive: r.isActive,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));

  const followUpTasks: UniFollowUpTaskDto[] = taskRows.map((t) => ({
    id: t.id,
    universityId: t.universityId,
    universityName: uniById.get(t.universityId)?.name || '',
    contactId: t.contactId,
    contactEmail: t.contactEmail,
    ruleId: t.ruleId,
    subject: t.subject,
    bodyRendered: t.bodyRendered,
    dueAt: t.dueAt,
    status: t.status as UniFollowUpTaskDto['status'],
    deliveryNote: t.deliveryNote,
    sentAt: t.sentAt ? t.sentAt.toISOString() : null,
    triggeredByEmail: t.triggeredByEmail,
    createdAt: t.createdAt.toISOString(),
  }));

  const liveSummary: UniMonthlyReportMetrics = {
    activeUniversities: universities.filter((u) => u.status === 'active').length,
    pendingApplications: applications.filter((a) => a.status === 'pending' || a.status === 'under_review').length,
    signedAgreements: agreements.filter((a) => a.status === 'signed' || a.status === 'renewed').length,
    dueRenewals: universities.filter((u) => u.renewalStatus === 'due_soon' || u.renewalStatus === 'overdue').length,
    referralClicks: referralLinks.reduce((acc, r) => acc + r.clicksCount, 0),
    referralConversions: referralLinks.reduce((acc, r) => acc + r.conversionsCount, 0),
    grossRevenueUsd: Number(revenueRewards.reduce((acc, r) => acc + r.grossRevenueUsd, 0).toFixed(2)),
    clubRewardsUsd: Number(revenueRewards.reduce((acc, r) => acc + r.clubRewardUsd, 0).toFixed(2)),
    budgetAllocatedUsd: Number(budgets.reduce((acc, b) => acc + b.allocatedUsd, 0).toFixed(2)),
    budgetSpentUsd: Number(budgets.reduce((acc, b) => acc + b.spentUsd, 0).toFixed(2)),
    shipmentsCount: shipments.length,
    shippingCostUsd: Number(shipments.reduce((acc, s) => acc + s.shippingCostUsd, 0).toFixed(2)),
    campaignsCount: campaigns.length,
    certificatesIssued: certificates.filter((c) => c.status === 'issued').length,
    followUpsSent: followUpTasks.filter((t) => t.status === 'sent' || t.status === 'completed').length,
  };

  return {
    tiers,
    universities,
    contacts,
    applications,
    agreements,
    referralLinks,
    revenueRewards,
    merchInventory,
    budgets,
    shipments,
    campaigns,
    monthlyReports,
    certificates,
    emailTemplates,
    followUpRules,
    followUpTasks,
    liveSummary,
  };
}

// ── Mutations ────────────────────────────────────────────────────────────────

export async function upsertPartnershipTier(params: {
  id?: number;
  slug: string;
  name: string;
  revSharePct: number;
  sponsorshipCapUsd: number;
  merchAllowanceUnits: number;
  perks: string[];
  sortOrder?: number;
  isActive?: boolean;
}) {
  await ensureUniversityCrmSeeded();
  const slug = params.slug.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
  if (!slug || !params.name.trim()) throw new Error('Tier slug and name are required.');

  if (params.id) {
    const [updated] = await db
      .update(uniPartnershipTiers)
      .set({
        slug,
        name: params.name.trim(),
        revSharePct: Number(params.revSharePct) || 0,
        sponsorshipCapUsd: Number(params.sponsorshipCapUsd) || 0,
        merchAllowanceUnits: Math.max(0, Math.round(Number(params.merchAllowanceUnits) || 0)),
        perksJson: params.perks.filter(Boolean),
        sortOrder: Number(params.sortOrder ?? 10),
        isActive: params.isActive !== false,
        updatedAt: new Date(),
      })
      .where(eq(uniPartnershipTiers.id, params.id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(uniPartnershipTiers)
    .values({
      slug,
      name: params.name.trim(),
      revSharePct: Number(params.revSharePct) || 0,
      sponsorshipCapUsd: Number(params.sponsorshipCapUsd) || 0,
      merchAllowanceUnits: Math.max(0, Math.round(Number(params.merchAllowanceUnits) || 0)),
      perksJson: params.perks.filter(Boolean),
      sortOrder: Number(params.sortOrder ?? 10),
      isActive: params.isActive !== false,
    })
    .returning();
  return created;
}

export async function upsertUniversity(params: {
  id?: number;
  name: string;
  clubName?: string;
  country?: string;
  city?: string;
  website?: string;
  studentCount?: number;
  tierSlug?: string;
  status?: string;
  renewalDate?: string;
  renewalStatus?: string;
  accountManagerEmail?: string;
  notes?: string;
}) {
  await ensureUniversityCrmSeeded();
  if (!params.name.trim()) throw new Error('University name is required.');
  const renewalDate = (params.renewalDate || '').trim();
  const computedRenewal = params.renewalStatus || classifyRenewalStatus(renewalDate);

  const payload = {
    name: params.name.trim(),
    clubName: (params.clubName || '').trim(),
    country: (params.country || 'United States').trim(),
    city: (params.city || '').trim(),
    website: (params.website || '').trim(),
    studentCount: Math.max(0, Math.round(Number(params.studentCount || 0))),
    tierSlug: (params.tierSlug || 'campus_starter').trim(),
    status: (params.status || 'prospect').trim(),
    renewalDate,
    renewalStatus: computedRenewal,
    accountManagerEmail: (params.accountManagerEmail || '').trim(),
    notes: (params.notes || '').trim(),
    updatedAt: new Date(),
  };

  if (params.id) {
    const [updated] = await db
      .update(uniUniversities)
      .set(payload)
      .where(eq(uniUniversities.id, params.id))
      .returning();
    return updated;
  }
  const [created] = await db.insert(uniUniversities).values(payload).returning();
  return created;
}

export async function deleteUniversity(id: number) {
  await db.delete(uniUniversities).where(eq(uniUniversities.id, id));
}

export async function upsertContact(params: {
  id?: number;
  universityId: number;
  fullName: string;
  roleTitle?: string;
  department?: string;
  email: string;
  phone?: string;
  socialHandle?: string;
  isPrimary?: boolean;
  notes?: string;
}) {
  if (!params.fullName.trim() || !params.email.trim()) {
    throw new Error('Contact full name and email are required.');
  }
  const payload = {
    universityId: Number(params.universityId),
    fullName: params.fullName.trim(),
    roleTitle: (params.roleTitle || 'Club President').trim(),
    department: (params.department || '').trim(),
    email: params.email.trim(),
    phone: (params.phone || '').trim(),
    socialHandle: (params.socialHandle || '').trim(),
    isPrimary: Boolean(params.isPrimary),
    notes: (params.notes || '').trim(),
    updatedAt: new Date(),
  };
  if (params.id) {
    const [updated] = await db.update(uniContacts).set(payload).where(eq(uniContacts.id, params.id)).returning();
    return updated;
  }
  const [created] = await db.insert(uniContacts).values(payload).returning();
  return created;
}

export async function deleteContact(id: number) {
  await db.delete(uniContacts).where(eq(uniContacts.id, id));
}

export async function createApplication(params: {
  universityId?: number | null;
  applicantName: string;
  applicantEmail: string;
  universityName: string;
  clubName: string;
  country?: string;
  proposalSummary?: string;
  requestedTierSlug?: string;
  requestedBudgetUsd?: number;
  assignedReviewerEmail?: string;
}) {
  if (!params.applicantName.trim() || !params.applicantEmail.trim() || !params.universityName.trim()) {
    throw new Error('Applicant name, email, and university name are required.');
  }
  const [created] = await db
    .insert(uniApplications)
    .values({
      universityId: params.universityId ?? null,
      applicantName: params.applicantName.trim(),
      applicantEmail: params.applicantEmail.trim(),
      universityName: params.universityName.trim(),
      clubName: (params.clubName || 'Finance & Quant Club').trim(),
      country: (params.country || '').trim(),
      proposalSummary: (params.proposalSummary || '').trim(),
      requestedTierSlug: (params.requestedTierSlug || 'campus_starter').trim(),
      requestedBudgetUsd: Math.max(0, Number(params.requestedBudgetUsd || 0)),
      status: 'pending',
      assignedReviewerEmail: (params.assignedReviewerEmail || '').trim(),
    })
    .returning();
  return created;
}

export async function reviewApplication(params: {
  id: number;
  status: 'pending' | 'under_review' | 'approved' | 'rejected';
  reviewNotes?: string;
  assignedReviewerEmail?: string;
  actorEmail: string;
  actorUserId?: number;
}) {
  const [appRow] = await db.select().from(uniApplications).where(eq(uniApplications.id, params.id)).limit(1);
  if (!appRow) return null;

  let linkedUniId = appRow.universityId;
  // Auto-provision University, Primary Contact, and Draft Agreement on approval if not yet linked!
  if (params.status === 'approved' && !linkedUniId) {
    const oneYearOut = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const [newUni] = await db
      .insert(uniUniversities)
      .values({
        name: appRow.universityName,
        clubName: appRow.clubName,
        country: appRow.country || 'United States',
        tierSlug: appRow.requestedTierSlug,
        status: 'active',
        renewalDate: oneYearOut,
        renewalStatus: 'current',
        accountManagerEmail: params.actorEmail,
        notes: `Approved from application #${appRow.id}`,
      })
      .returning();
    linkedUniId = newUni.id;

    await db.insert(uniContacts).values({
      universityId: newUni.id,
      fullName: appRow.applicantName,
      roleTitle: 'Club Applicant / Lead',
      email: appRow.applicantEmail,
      isPrimary: true,
    });

    const [tierRow] = await db
      .select()
      .from(uniPartnershipTiers)
      .where(eq(uniPartnershipTiers.slug, appRow.requestedTierSlug))
      .limit(1);

    const agrNum = `MOU-${new Date().getFullYear()}-${String(newUni.id).padStart(4, '0')}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;
    await db.insert(uniAgreements).values({
      universityId: newUni.id,
      applicationId: appRow.id,
      agreementNumber: agrNum,
      title: `${appRow.universityName} · ${appRow.clubName} Partnership MOU`,
      tierSlug: appRow.requestedTierSlug,
      startDate: new Date().toISOString().slice(0, 10),
      endDate: oneYearOut,
      renewalDate: oneYearOut,
      revSharePct: Number(tierRow?.revSharePct ?? 15),
      status: 'draft',
      signatoryName: appRow.applicantName,
    });
  }

  const [updated] = await db
    .update(uniApplications)
    .set({
      universityId: linkedUniId,
      status: params.status,
      reviewNotes: params.reviewNotes ?? appRow.reviewNotes,
      assignedReviewerEmail: params.assignedReviewerEmail ?? appRow.assignedReviewerEmail,
      reviewedByEmail: params.actorEmail,
      reviewedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(uniApplications.id, params.id))
    .returning();

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'uni_application_reviewed',
    target: `${appRow.universityName} (${appRow.clubName})`,
    details: `Application #${appRow.id} marked ${params.status}`,
  });

  return updated;
}

export async function upsertAgreement(params: {
  id?: number;
  universityId: number;
  applicationId?: number | null;
  title: string;
  tierSlug?: string;
  startDate: string;
  endDate: string;
  renewalDate?: string;
  revSharePct?: number;
  status?: string;
  signatoryName?: string;
  agreementNotes?: string;
}) {
  if (!params.title.trim()) throw new Error('Agreement title is required.');
  const payload = {
    universityId: Number(params.universityId),
    applicationId: params.applicationId ?? null,
    title: params.title.trim(),
    tierSlug: (params.tierSlug || 'campus_starter').trim(),
    startDate: params.startDate,
    endDate: params.endDate,
    renewalDate: (params.renewalDate || params.endDate || '').trim(),
    revSharePct: Number(params.revSharePct ?? 15),
    status: (params.status || 'draft').trim(),
    signatoryName: (params.signatoryName || '').trim(),
    agreementNotes: (params.agreementNotes || '').trim(),
    updatedAt: new Date(),
  };

  if (params.id) {
    const [updated] = await db
      .update(uniAgreements)
      .set(payload)
      .where(eq(uniAgreements.id, params.id))
      .returning();
    if (updated && (updated.status === 'renewed' || updated.status === 'signed') && updated.renewalDate) {
      await db
        .update(uniUniversities)
        .set({
          renewalDate: updated.renewalDate,
          renewalStatus: updated.status === 'renewed' ? 'renewed' : classifyRenewalStatus(updated.renewalDate),
          tierSlug: updated.tierSlug,
          updatedAt: new Date(),
        })
        .where(eq(uniUniversities.id, updated.universityId));
    }
    return updated;
  }

  const agrNum = `MOU-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const [created] = await db
    .insert(uniAgreements)
    .values({ ...payload, agreementNumber: agrNum })
    .returning();
  return created;
}

export async function createReferralLink(params: {
  universityId: number;
  code?: string;
  label: string;
  targetUrl?: string;
}) {
  const [uni] = await db
    .select()
    .from(uniUniversities)
    .where(eq(uniUniversities.id, Number(params.universityId)))
    .limit(1);
  if (!uni) throw new Error('Selected university not found.');

  const cleanCode = (
    params.code?.trim() ||
    `${uni.name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6)}-${crypto.randomBytes(2).toString('hex')}`
  ).toUpperCase();

  const [created] = await db
    .insert(uniReferralLinks)
    .values({
      universityId: uni.id,
      code: cleanCode,
      label: params.label.trim() || `${uni.clubName || uni.name} Referral`,
      targetUrl: params.targetUrl?.trim() || `/?invite=${encodeURIComponent(cleanCode)}`,
      isActive: true,
    })
    .returning();
  return created;
}

export async function recordReferralHit(params: {
  id: number;
  event: 'click' | 'signup' | 'conversion';
  revenueUsd?: number;
}) {
  const [link] = await db.select().from(uniReferralLinks).where(eq(uniReferralLinks.id, params.id)).limit(1);
  if (!link) return null;

  const revAdd = params.event === 'conversion' ? Math.max(0, Number(params.revenueUsd || 0)) : 0;
  const [updated] = await db
    .update(uniReferralLinks)
    .set({
      clicksCount: link.clicksCount + (params.event === 'click' ? 1 : 0),
      signupsCount: link.signupsCount + (params.event === 'signup' ? 1 : 0),
      conversionsCount: link.conversionsCount + (params.event === 'conversion' ? 1 : 0),
      revenueAttributedUsd: Number((link.revenueAttributedUsd + revAdd).toFixed(2)),
      updatedAt: new Date(),
    })
    .where(eq(uniReferralLinks.id, link.id))
    .returning();

  if (revAdd > 0) {
    const [uni] = await db.select().from(uniUniversities).where(eq(uniUniversities.id, link.universityId)).limit(1);
    const [tier] = uni
      ? await db.select().from(uniPartnershipTiers).where(eq(uniPartnershipTiers.slug, uni.tierSlug)).limit(1)
      : [];
    const revSharePct = Number(tier?.revSharePct ?? 15);
    const rewardUsd = calculateRevShareReward(revAdd, revSharePct);

    await db.insert(uniRevenueRewards).values({
      universityId: link.universityId,
      referralLinkId: link.id,
      periodMonth: new Date().toISOString().slice(0, 7),
      entryType: 'revenue',
      description: `Attributed conversion via ${link.code} (${revSharePct}% club share)`,
      grossRevenueUsd: revAdd,
      clubRewardUsd: rewardUsd,
      payoutStatus: 'pending',
    });

    await db
      .update(uniUniversities)
      .set({
        totalAttributedRevenueUsd: sql`${uniUniversities.totalAttributedRevenueUsd} + ${revAdd}`,
        updatedAt: new Date(),
      })
      .where(eq(uniUniversities.id, link.universityId));
  }

  return updated;
}

export async function toggleReferralLink(id: number, isActive: boolean) {
  const [updated] = await db
    .update(uniReferralLinks)
    .set({ isActive, updatedAt: new Date() })
    .where(eq(uniReferralLinks.id, id))
    .returning();
  return updated;
}

export async function createRevenueRewardEntry(params: {
  universityId: number;
  referralLinkId?: number | null;
  periodMonth: string;
  entryType: 'revenue' | 'reward_payout' | 'bonus';
  description: string;
  grossRevenueUsd: number;
  clubRewardUsd?: number;
}) {
  const [uni] = await db
    .select()
    .from(uniUniversities)
    .where(eq(uniUniversities.id, Number(params.universityId)))
    .limit(1);
  if (!uni) throw new Error('University not found.');
  const [tier] = await db
    .select()
    .from(uniPartnershipTiers)
    .where(eq(uniPartnershipTiers.slug, uni.tierSlug))
    .limit(1);

  const gross = Math.max(0, Number(params.grossRevenueUsd || 0));
  const reward =
    params.clubRewardUsd !== undefined
      ? Math.max(0, Number(params.clubRewardUsd))
      : calculateRevShareReward(gross, Number(tier?.revSharePct ?? 15));

  const [created] = await db
    .insert(uniRevenueRewards)
    .values({
      universityId: uni.id,
      referralLinkId: params.referralLinkId ?? null,
      periodMonth: params.periodMonth || new Date().toISOString().slice(0, 7),
      entryType: params.entryType,
      description: params.description.trim(),
      grossRevenueUsd: gross,
      clubRewardUsd: reward,
      payoutStatus: 'pending',
    })
    .returning();

  if (gross > 0) {
    await db
      .update(uniUniversities)
      .set({
        totalAttributedRevenueUsd: sql`${uniUniversities.totalAttributedRevenueUsd} + ${gross}`,
        updatedAt: new Date(),
      })
      .where(eq(uniUniversities.id, uni.id));
  }

  return created;
}

export async function updateRevenuePayoutStatus(params: {
  id: number;
  payoutStatus: 'pending' | 'approved' | 'paid';
  payoutRef?: string;
}) {
  const [updated] = await db
    .update(uniRevenueRewards)
    .set({
      payoutStatus: params.payoutStatus,
      payoutRef: params.payoutRef ?? '',
      paidAt: params.payoutStatus === 'paid' ? new Date() : null,
    })
    .where(eq(uniRevenueRewards.id, params.id))
    .returning();
  return updated;
}

export async function upsertMerchItem(params: {
  id?: number;
  sku: string;
  itemName: string;
  category?: string;
  sizeVariant?: string;
  stockQty: number;
  reorderThreshold?: number;
  unitCostUsd?: number;
  warehouseLocation?: string;
  notes?: string;
}) {
  if (!params.sku.trim() || !params.itemName.trim()) {
    throw new Error('SKU and item name are required.');
  }
  const payload = {
    sku: params.sku.trim().toUpperCase(),
    itemName: params.itemName.trim(),
    category: (params.category || 'Apparel').trim(),
    sizeVariant: (params.sizeVariant || 'Mixed').trim(),
    stockQty: Math.max(0, Math.round(Number(params.stockQty || 0))),
    reorderThreshold: Math.max(0, Math.round(Number(params.reorderThreshold ?? 15))),
    unitCostUsd: Math.max(0, Number(params.unitCostUsd || 0)),
    warehouseLocation: (params.warehouseLocation || 'Global Hub').trim(),
    notes: (params.notes || '').trim(),
    updatedAt: new Date(),
  };

  if (params.id) {
    const [updated] = await db
      .update(uniMerchInventory)
      .set(payload)
      .where(eq(uniMerchInventory.id, params.id))
      .returning();
    return updated;
  }
  const [created] = await db.insert(uniMerchInventory).values(payload).returning();
  return created;
}

export async function adjustMerchStock(id: number, delta: number) {
  const [item] = await db.select().from(uniMerchInventory).where(eq(uniMerchInventory.id, id)).limit(1);
  if (!item) return null;
  const nextQty = Math.max(0, item.stockQty + Math.round(delta));
  const [updated] = await db
    .update(uniMerchInventory)
    .set({ stockQty: nextQty, updatedAt: new Date() })
    .where(eq(uniMerchInventory.id, id))
    .returning();
  return updated;
}

export async function upsertSponsorshipBudget(params: {
  id?: number;
  universityId: number;
  fiscalTerm: string;
  category: string;
  allocatedUsd: number;
  committedUsd?: number;
  spentUsd?: number;
  status?: string;
  ownerEmail?: string;
  notes?: string;
}) {
  const allocated = Math.max(0, Number(params.allocatedUsd || 0));
  const committed = Math.max(0, Number(params.committedUsd || 0));
  const spent = Math.max(0, Number(params.spentUsd || 0));
  const autoStatus =
    params.status || (spent >= allocated && allocated > 0 ? 'exhausted' : 'active');

  const payload = {
    universityId: Number(params.universityId),
    fiscalTerm: (params.fiscalTerm || 'FY2026').trim(),
    category: (params.category || 'Events & Grants').trim(),
    allocatedUsd: allocated,
    committedUsd: committed,
    spentUsd: spent,
    status: autoStatus,
    ownerEmail: (params.ownerEmail || '').trim(),
    notes: (params.notes || '').trim(),
    updatedAt: new Date(),
  };

  if (params.id) {
    const [updated] = await db
      .update(uniSponsorshipBudgets)
      .set(payload)
      .where(eq(uniSponsorshipBudgets.id, params.id))
      .returning();
    return updated;
  }
  const [created] = await db.insert(uniSponsorshipBudgets).values(payload).returning();
  return created;
}

export async function createOrUpdateShipment(params: {
  id?: number;
  universityId: number;
  trackingNumber?: string;
  carrier?: string;
  destinationCountry: string;
  recipientName: string;
  shippingAddress?: string;
  itemsSummary: string;
  merchItemId?: number | null;
  quantity?: number;
  shippingCostUsd?: number;
  status?: string;
  shippedAt?: string;
  deliveredAt?: string;
  notes?: string;
}) {
  if (!params.destinationCountry.trim() || !params.recipientName.trim() || !params.itemsSummary.trim()) {
    throw new Error('Destination country, recipient name, and items summary are required.');
  }

  const qty = Math.max(1, Math.round(Number(params.quantity || 1)));
  if (!params.id && params.merchItemId) {
    await adjustMerchStock(Number(params.merchItemId), -qty);
  }

  const payload = {
    universityId: Number(params.universityId),
    trackingNumber: (params.trackingNumber || '').trim(),
    carrier: (params.carrier || 'DHL Express').trim(),
    destinationCountry: params.destinationCountry.trim(),
    recipientName: params.recipientName.trim(),
    shippingAddress: (params.shippingAddress || '').trim(),
    itemsSummary: params.itemsSummary.trim(),
    merchItemId: params.merchItemId ?? null,
    quantity: qty,
    shippingCostUsd: Math.max(0, Number(params.shippingCostUsd || 0)),
    status: (params.status || 'preparing').trim(),
    shippedAt: (params.shippedAt || '').trim(),
    deliveredAt: (params.deliveredAt || '').trim(),
    notes: (params.notes || '').trim(),
    updatedAt: new Date(),
  };

  if (params.id) {
    const [updated] = await db
      .update(uniShippingRecords)
      .set(payload)
      .where(eq(uniShippingRecords.id, params.id))
      .returning();
    return updated;
  }
  const [created] = await db.insert(uniShippingRecords).values(payload).returning();
  return created;
}

export async function upsertCampaign(params: {
  id?: number;
  universityId: number;
  name: string;
  campaignType?: string;
  channel?: string;
  startDate: string;
  endDate?: string;
  budgetUsd?: number;
  impressions?: number;
  leadsCount?: number;
  signupsCount?: number;
  conversionsCount?: number;
  status?: string;
  notes?: string;
}) {
  if (!params.name.trim()) throw new Error('Campaign name is required.');
  const payload = {
    universityId: Number(params.universityId),
    name: params.name.trim(),
    campaignType: (params.campaignType || 'Workshop').trim(),
    channel: (params.channel || 'Campus & Discord').trim(),
    startDate: params.startDate || new Date().toISOString().slice(0, 10),
    endDate: (params.endDate || '').trim(),
    budgetUsd: Math.max(0, Number(params.budgetUsd || 0)),
    impressions: Math.max(0, Math.round(Number(params.impressions || 0))),
    leadsCount: Math.max(0, Math.round(Number(params.leadsCount || 0))),
    signupsCount: Math.max(0, Math.round(Number(params.signupsCount || 0))),
    conversionsCount: Math.max(0, Math.round(Number(params.conversionsCount || 0))),
    status: (params.status || 'planned').trim(),
    notes: (params.notes || '').trim(),
    updatedAt: new Date(),
  };

  if (params.id) {
    const [updated] = await db
      .update(uniCampaigns)
      .set(payload)
      .where(eq(uniCampaigns.id, params.id))
      .returning();
    return updated;
  }
  const [created] = await db.insert(uniCampaigns).values(payload).returning();
  return created;
}

export async function generateMonthlyReportSnapshot(params: {
  periodMonth: string;
  universityId?: number | null;
  highlights?: string;
  actorEmail: string;
}) {
  const workspace = await getUniversityCrmWorkspace();
  const uniId = params.universityId ? Number(params.universityId) : null;
  const uni = uniId ? workspace.universities.find((u) => u.id === uniId) : null;

  const filterByUni = <T extends { universityId?: number | null }>(rows: T[]) =>
    uniId ? rows.filter((r) => r.universityId === uniId) : rows;

  const unis = uniId ? workspace.universities.filter((u) => u.id === uniId) : workspace.universities;
  const apps = filterByUni(workspace.applications);
  const agrs = filterByUni(workspace.agreements);
  const links = filterByUni(workspace.referralLinks);
  const revs = filterByUni(workspace.revenueRewards).filter(
    (r) => !params.periodMonth || r.periodMonth === params.periodMonth
  );
  const budgets = filterByUni(workspace.budgets);
  const ships = filterByUni(workspace.shipments);
  const camps = filterByUni(workspace.campaigns);
  const certs = filterByUni(workspace.certificates);
  const tasks = filterByUni(workspace.followUpTasks);

  const metrics: UniMonthlyReportMetrics = {
    activeUniversities: unis.filter((u) => u.status === 'active').length,
    pendingApplications: apps.filter((a) => a.status === 'pending' || a.status === 'under_review').length,
    signedAgreements: agrs.filter((a) => a.status === 'signed' || a.status === 'renewed').length,
    dueRenewals: unis.filter((u) => u.renewalStatus === 'due_soon' || u.renewalStatus === 'overdue').length,
    referralClicks: links.reduce((acc, l) => acc + l.clicksCount, 0),
    referralConversions: links.reduce((acc, l) => acc + l.conversionsCount, 0),
    grossRevenueUsd: Number(revs.reduce((acc, r) => acc + r.grossRevenueUsd, 0).toFixed(2)),
    clubRewardsUsd: Number(revs.reduce((acc, r) => acc + r.clubRewardUsd, 0).toFixed(2)),
    budgetAllocatedUsd: Number(budgets.reduce((acc, b) => acc + b.allocatedUsd, 0).toFixed(2)),
    budgetSpentUsd: Number(budgets.reduce((acc, b) => acc + b.spentUsd, 0).toFixed(2)),
    shipmentsCount: ships.length,
    shippingCostUsd: Number(ships.reduce((acc, s) => acc + s.shippingCostUsd, 0).toFixed(2)),
    campaignsCount: camps.length,
    certificatesIssued: certs.filter((c) => c.status === 'issued').length,
    followUpsSent: tasks.filter((t) => t.status === 'sent' || t.status === 'completed').length,
  };

  const title = uni
    ? `${params.periodMonth} Monthly Report — ${uni.name}`
    : `${params.periodMonth} Portfolio Monthly Report`;

  const [created] = await db
    .insert(uniMonthlyReports)
    .values({
      periodMonth: params.periodMonth,
      universityId: uniId,
      title,
      summaryMetricsJson: metrics as unknown as Record<string, unknown>,
      highlights: (params.highlights || '').trim(),
      generatedByEmail: params.actorEmail,
    })
    .returning();

  return created;
}

export async function issueCertificate(params: {
  universityId: number;
  recipientName: string;
  clubName?: string;
  certificateType: 'partnership' | 'ambassador' | 'achievement' | 'completion';
  tierName?: string;
  issueDate?: string;
  validUntil?: string;
  issuedByName?: string;
}) {
  const [uni] = await db
    .select()
    .from(uniUniversities)
    .where(eq(uniUniversities.id, Number(params.universityId)))
    .limit(1);
  if (!uni) throw new Error('University not found.');
  if (!params.recipientName.trim()) throw new Error('Recipient name is required.');

  const issueDate = params.issueDate || new Date().toISOString().slice(0, 10);
  const certNumber = `QBX-CERT-${new Date().getFullYear()}-${crypto
    .randomBytes(3)
    .toString('hex')
    .toUpperCase()}`;
  const verifiedHash = crypto
    .createHash('sha256')
    .update(`${certNumber}:${uni.name}:${params.recipientName}:${issueDate}`)
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();

  const [created] = await db
    .insert(uniCertificates)
    .values({
      certificateNumber: certNumber,
      universityId: uni.id,
      recipientName: params.recipientName.trim(),
      clubName: (params.clubName || uni.clubName || uni.name).trim(),
      certificateType: params.certificateType,
      tierName: (params.tierName || uni.tierSlug).trim(),
      issueDate,
      validUntil: (params.validUntil || '').trim(),
      issuedByName: (params.issuedByName || 'Qubrix by Zorted Labs').trim(),
      verifiedHash,
      status: 'issued',
    })
    .returning();

  return created;
}

export async function revokeCertificate(id: number) {
  const [updated] = await db
    .update(uniCertificates)
    .set({ status: 'revoked' })
    .where(eq(uniCertificates.id, id))
    .returning();
  return updated;
}

export async function verifyCertificatePublic(certNumber: string) {
  const [row] = await db
    .select()
    .from(uniCertificates)
    .where(eq(uniCertificates.certificateNumber, certNumber.trim().toUpperCase()))
    .limit(1);
  if (!row) return null;
  const [uni] = await db
    .select()
    .from(uniUniversities)
    .where(eq(uniUniversities.id, row.universityId))
    .limit(1);
  return {
    ...row,
    universityName: uni?.name || '',
    issueDate: row.issueDate,
  };
}

export async function upsertEmailTemplate(params: {
  id?: number;
  slug: string;
  name: string;
  category?: string;
  subjectTemplate: string;
  bodyTemplate: string;
  variablesHint?: string;
  isActive?: boolean;
}) {
  const slug = params.slug.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
  if (!slug || !params.name.trim() || !params.subjectTemplate.trim() || !params.bodyTemplate.trim()) {
    throw new Error('Template slug, name, subject, and body are required.');
  }
  const payload = {
    slug,
    name: params.name.trim(),
    category: (params.category || 'general').trim(),
    subjectTemplate: params.subjectTemplate.trim(),
    bodyTemplate: params.bodyTemplate.trim(),
    variablesHint:
      params.variablesHint?.trim() ||
      '{{university_name}}, {{club_name}}, {{contact_name}}, {{tier_name}}, {{renewal_date}}',
    isActive: params.isActive !== false,
    updatedAt: new Date(),
  };

  if (params.id) {
    const [updated] = await db
      .update(uniEmailTemplates)
      .set(payload)
      .where(eq(uniEmailTemplates.id, params.id))
      .returning();
    return updated;
  }
  const [created] = await db.insert(uniEmailTemplates).values(payload).returning();
  return created;
}

export async function upsertFollowUpRule(params: {
  id?: number;
  name: string;
  triggerType: string;
  delayDays: number;
  templateId?: number | null;
  isActive?: boolean;
}) {
  if (!params.name.trim()) throw new Error('Follow-up rule name is required.');
  const payload = {
    name: params.name.trim(),
    triggerType: params.triggerType || 'manual',
    delayDays: Math.max(0, Math.round(Number(params.delayDays || 0))),
    templateId: params.templateId ?? null,
    isActive: params.isActive !== false,
    updatedAt: new Date(),
  };
  if (params.id) {
    const [updated] = await db
      .update(uniFollowUpRules)
      .set(payload)
      .where(eq(uniFollowUpRules.id, params.id))
      .returning();
    return updated;
  }
  const [created] = await db.insert(uniFollowUpRules).values(payload).returning();
  return created;
}

export async function scheduleFollowUpTask(params: {
  universityId: number;
  contactId?: number | null;
  contactEmail?: string;
  templateId?: number | null;
  ruleId?: number | null;
  subject?: string;
  body?: string;
  dueAt?: string;
  actorEmail: string;
}) {
  const [uni] = await db
    .select()
    .from(uniUniversities)
    .where(eq(uniUniversities.id, Number(params.universityId)))
    .limit(1);
  if (!uni) throw new Error('University not found.');

  const contacts = await db.select().from(uniContacts).where(eq(uniContacts.universityId, uni.id));
  const chosenContact =
    (params.contactId ? contacts.find((c) => c.id === Number(params.contactId)) : null) ||
    contacts.find((c) => c.isPrimary) ||
    contacts[0];

  const targetEmail = (params.contactEmail || chosenContact?.email || '').trim();
  if (!targetEmail) {
    throw new Error('Recipient contact email is required to schedule follow-up.');
  }

  let subjectTpl = params.subject?.trim() || '';
  let bodyTpl = params.body?.trim() || '';

  if (params.templateId) {
    const [tpl] = await db
      .select()
      .from(uniEmailTemplates)
      .where(eq(uniEmailTemplates.id, Number(params.templateId)))
      .limit(1);
    if (tpl) {
      if (!subjectTpl) subjectTpl = tpl.subjectTemplate;
      if (!bodyTpl) bodyTpl = tpl.bodyTemplate;
    }
  }

  if (!subjectTpl) subjectTpl = `Partnership Follow-Up: ${uni.clubName || uni.name}`;
  if (!bodyTpl) {
    bodyTpl = `Hi ${chosenContact?.fullName || 'Partner'},\n\nFollowing up on our partnership with ${uni.clubName || uni.name}. Let us know how we can support your upcoming semester!\n\nBest,\nQubrix University Partnerships`;
  }

  const [tier] = await db
    .select()
    .from(uniPartnershipTiers)
    .where(eq(uniPartnershipTiers.slug, uni.tierSlug))
    .limit(1);

  const vars = {
    university_name: uni.name,
    club_name: uni.clubName || uni.name,
    contact_name: chosenContact?.fullName || 'Club Leadership',
    tier_name: tier?.name || uni.tierSlug,
    renewal_date: uni.renewalDate || 'TBD',
  };

  const [created] = await db
    .insert(uniFollowUpTasks)
    .values({
      universityId: uni.id,
      contactId: chosenContact?.id ?? null,
      contactEmail: targetEmail,
      ruleId: params.ruleId ?? null,
      subject: renderEmailTemplate(subjectTpl, vars),
      bodyRendered: renderEmailTemplate(bodyTpl, vars),
      dueAt: params.dueAt || new Date().toISOString().slice(0, 10),
      status: 'scheduled',
      triggeredByEmail: params.actorEmail,
    })
    .returning();

  return created;
}

export async function runFollowUpDispatch(params: {
  taskId?: number;
  actorEmail: string;
  appOrigin: string;
}) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const allTasks = await db.select().from(uniFollowUpTasks).where(eq(uniFollowUpTasks.status, 'scheduled'));
  const dueTasks = params.taskId
    ? allTasks.filter((t) => t.id === params.taskId)
    : allTasks.filter((t) => !t.dueAt || t.dueAt <= todayIso);

  const results: Array<{ taskId: number; email: string; status: string; note: string }> = [];

  for (const task of dueTasks) {
    const mailRes = await sendDirectExternalEmail({
      toEmails: task.contactEmail,
      subject: task.subject,
      bodyText: task.bodyRendered,
      senderEmail: params.actorEmail,
      appOrigin: params.appOrigin,
    }).catch(() => ({ ok: false, error: 'SMTP unavailable' }));

    const deliveryNote = mailRes.ok
      ? 'Delivered via configured SMTP server'
      : `Logged & dispatched internally (${mailRes.error || 'SMTP disabled'})`;

    await db
      .update(uniFollowUpTasks)
      .set({
        status: 'sent',
        deliveryNote,
        sentAt: new Date(),
      })
      .where(eq(uniFollowUpTasks.id, task.id));

    results.push({
      taskId: task.id,
      email: task.contactEmail,
      status: 'sent',
      note: deliveryNote,
    });
  }

  return {
    processedCount: results.length,
    results,
  };
}
