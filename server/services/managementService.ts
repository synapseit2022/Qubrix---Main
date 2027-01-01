import crypto from 'node:crypto';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  agencyLicenseKeys,
  agencyLicenseRedemptions,
  agencyPayouts,
  alerts,
  announcements,
  apiUsageLogs,
  authorizedSignatories,
  cmsDocuments,
  feedbackItems,
  feedbackVotes,
  marketingAgencies,
  memberCrmMetadata,
  rolePermissions,
  subscriptionPayments,
  supportNotes,
  supportTicketMessages,
  supportTickets,
  upgradeRequests,
  userSessions,
  users,
  watchlists,
} from '../../src/db/schema.ts';
import {
  adminListAgencyPayoutRequests,
  ensureAgencySchemaReady,
  normalizeAllowedModes,
  normalizePartnershipMode,
} from './agencyService.ts';
import type {
  AgencyApprovalStatus,
  AgencyPartnershipMode,
  AgencyPayoutRequestDto,
} from '../../src/types/agency.ts';
import { normalizeUserRole, recordAdminAuditLog } from './accessControlService.ts';
import { isValidEmail, sendAutoPaymentLoginDetailsEmail } from './mailService.ts';
import type {
  AgencyOfferType,
  AgencyPayoutDto,
  AgentPerformanceMetricDto,
  AnnouncementDto,
  BillingLedgerRecordDto,
  BillingLedgerSummaryDto,
  CmsDocumentDto,
  CrmMemberRecordDto,
  CrmOverviewDto,
  FeedbackItemDto,
  MarketingAgencyDto,
  RolePermissionMatrixRowDto,
  SupportTicketDto,
  SupportTicketMessageDto,
  TeamPerformanceDto,
  TicketCategory,
  TicketPriority,
  TicketStatus,
  UserSessionRecordDto,
} from '../../src/types/management.ts';

let mgmtSeedPromise: Promise<void> | null = null;

const DEFAULT_CMS_DOCS: Array<{
  slug: CmsDocumentDto['slug'];
  title: string;
  version: string;
  content: string;
}> = [
  {
    slug: 'terms',
    title: 'Terms of Service',
    version: '2.1',
    content: [
      'Qubrix Quantitative Terminal ("Qubrix", operated by Zorted Labs) provides market analytics, quantitative modeling, watchlists, and subscription workspace tools for informational and educational purposes.',
      '',
      '1. Account Eligibility & Security: You are responsible for maintaining control of your Firebase login credentials and connected exchange API keys (read-only permissions recommended).',
      '2. Subscriptions & Billing: Paid tiers (Pro Trader, VIP Institutional) are billed via Stripe or verified on-chain USDC transfers. Access renews per your selected monthly or annual cycle unless cancelled.',
      '3. Acceptable Use: Automated scraping, credential sharing across multiple users, or bypassing feature rate limits may result in session revocation or account suspension.',
      '4. Service Modifications: Zorted Labs may update platform capabilities, feature availability, or pricing with notice published in the Announcements & Changelog portal.',
    ].join('\n'),
  },
  {
    slug: 'privacy',
    title: 'Privacy Policy',
    version: '2.0',
    content: [
      'Qubrix collects only the account, subscription, and preference records required to operate your workspace securely.',
      '',
      '1. Identity & Session Records: Authentication is handled by Firebase Auth. Active session metadata (device label, last seen timestamp, anonymized IP) is stored strictly for account security and admin session revocation.',
      '2. Encrypted Secrets: Third-party delivery tokens (Telegram/Discord) and read-only portfolio keys are encrypted at rest using AES-256-GCM before storage.',
      '3. Communications: Transactional billing notices and support ticket updates are sent to your verified email; marketing digests require your explicit opt-in toggle in Settings.',
    ].join('\n'),
  },
  {
    slug: 'disclaimer',
    title: 'Risk & Quantitative Disclaimer',
    version: '1.4',
    content: [
      'Nothing presented in Qubrix Quantitative Terminal constitutes personalized financial, investment, tax, or legal advice.',
      '',
      'Cryptocurrency, derivatives, and US equity markets carry substantial risk of loss. Historical accuracy ledgers, walk-forward backtests, and multi-timeframe consensus plans reflect statistical modeling and do not guarantee future performance. Always apply strict position sizing and independent risk management.',
    ].join('\n'),
  },
  {
    slug: 'faq',
    title: 'Platform FAQ & Help Guide',
    version: '1.8',
    content: [
      'Q: How do I upgrade or redeem a coupon code?',
      'A: Visit Packages & Plan in the sidebar to enter an Admin-issued coupon code, pay via Stripe card, or submit an on-chain USDC transaction hash for instant verification.',
      '',
      'Q: How can I contact Support or report a bug?',
      'A: Open Help & Support from the sidebar to submit a prioritized ticket or vote on bugs/features in the Feedback Board.',
      '',
      'Q: How do I download my subscription invoice?',
      'A: Open Help & Support -> Billing & Invoices to download a formatted PDF tax receipt for any completed payment.',
    ].join('\n'),
  },
  {
    slug: 'brand',
    title: 'Brand & Support Contact Settings',
    version: '1.0',
    content: [
      'Company Name: Zorted Labs (Qubrix Terminal)',
      'Support SLA Target: Under 2 Hours for Pro & VIP Members',
      'Support Email: support@qubrix.io',
      'Official Portal: https://qubrix.io',
    ].join('\n'),
  },
];

const DEFAULT_ROLE_PERMISSIONS: Array<{
  role: string;
  label: string;
  canManageTickets: boolean;
  canViewBilling: boolean;
  canIssueRefunds: boolean;
  canManageAgencies: boolean;
  canManageCrm: boolean;
  canPublishComms: boolean;
  canManageSecurity: boolean;
}> = [
  {
    role: 'admin',
    label: 'Administrator (Full Control)',
    canManageTickets: true,
    canViewBilling: true,
    canIssueRefunds: true,
    canManageAgencies: true,
    canManageCrm: true,
    canPublishComms: true,
    canManageSecurity: true,
  },
  {
    role: 'support',
    label: 'Support Operations Agent',
    canManageTickets: true,
    canViewBilling: true,
    canIssueRefunds: false,
    canManageAgencies: false,
    canManageCrm: true,
    canPublishComms: false,
    canManageSecurity: false,
  },
  {
    role: 'apptester',
    label: 'AppTester (QA & Feedback)',
    canManageTickets: false,
    canViewBilling: false,
    canIssueRefunds: false,
    canManageAgencies: false,
    canManageCrm: false,
    canPublishComms: false,
    canManageSecurity: false,
  },
  {
    role: 'member',
    label: 'Standard Member',
    canManageTickets: false,
    canViewBilling: false,
    canIssueRefunds: false,
    canManageAgencies: false,
    canManageCrm: false,
    canPublishComms: false,
    canManageSecurity: false,
  },
];

export async function ensureManagementSeeded(): Promise<void> {
  if (mgmtSeedPromise) return mgmtSeedPromise;
  mgmtSeedPromise = (async () => {
    try {
      for (const doc of DEFAULT_CMS_DOCS) {
        await db
          .insert(cmsDocuments)
          .values({
            slug: doc.slug,
            title: doc.title,
            content: doc.content,
            version: doc.version,
            requireReaccept: false,
            updatedByEmail: 'system',
          })
          .onConflictDoNothing({ target: cmsDocuments.slug });
      }

      for (const rp of DEFAULT_ROLE_PERMISSIONS) {
        await db
          .insert(rolePermissions)
          .values(rp)
          .onConflictDoNothing({ target: rolePermissions.role });
      }

      const existingAnnouncements = await db.select({ id: announcements.id }).from(announcements).limit(1);
      if (existingAnnouncements.length === 0) {
        await db.insert(announcements).values([
          {
            title: 'Qubrix Operations & Helpdesk Suite Live',
            message:
              'Members can now submit support tickets, download PDF billing receipts, browse live Legal/FAQ docs, and vote on product feedback directly in Help & Support.',
            type: 'changelog',
            severity: 'success',
            targetAudience: 'all',
            versionTag: 'v3.2.0',
            isActive: true,
            dismissible: true,
            createdByEmail: 'system',
          },
        ]);
      }
    } catch (err) {
      mgmtSeedPromise = null;
      throw err;
    }
  })();
  return mgmtSeedPromise;
}

// ── 1. Support Tickets & Helpdesk ────────────────────────────────────────────

function formatTicketDto(
  t: typeof supportTickets.$inferSelect,
  msgs: Array<typeof supportTicketMessages.$inferSelect>,
  includeInternal: boolean
): SupportTicketDto {
  const visibleMsgs: SupportTicketMessageDto[] = msgs
    .filter((m) => includeInternal || !m.isInternalNote)
    .map((m) => ({
      id: m.id,
      ticketId: m.ticketId,
      authorUserId: m.authorUserId,
      authorEmail: m.authorEmail,
      authorRole: m.authorRole,
      isInternalNote: m.isInternalNote,
      message: m.message,
      createdAt: m.createdAt.toISOString(),
    }));

  const responseMinutes =
    t.firstRespondedAt != null
      ? Math.max(1, Math.round((t.firstRespondedAt.getTime() - t.createdAt.getTime()) / 60_000))
      : null;

  const resolutionMinutes =
    t.resolvedAt != null
      ? Math.max(1, Math.round((t.resolvedAt.getTime() - t.createdAt.getTime()) / 60_000))
      : null;

  return {
    id: t.id,
    ticketNumber: t.ticketNumber,
    userId: t.userId,
    userEmail: t.userEmail,
    requesterName: t.requesterName || '',
    subject: t.subject,
    category: t.category as TicketCategory,
    priority: t.priority as TicketPriority,
    status: t.status as TicketStatus,
    departmentSlug: t.departmentSlug || 'general_support',
    departmentName: t.departmentName || 'General Support',
    routedByRule: t.routedByRule || '',
    routingMode: (t.routingMode === 'manual' ? 'manual' : 'auto') as 'auto' | 'manual',
    sourceChannel: (t.sourceChannel === 'crm' || t.sourceChannel === 'chat' ? t.sourceChannel : 'portal') as
      | 'portal'
      | 'crm'
      | 'chat',
    lastMessagePreview:
      t.lastMessagePreview ||
      visibleMsgs[visibleMsgs.length - 1]?.message?.slice(0, 140) ||
      '',
    unreadForUser: Boolean(t.unreadForUser),
    unreadForStaff: Boolean(t.unreadForStaff),
    assignedAgentUserId: t.assignedAgentUserId,
    assignedAgentEmail: t.assignedAgentEmail,
    firstRespondedAt: t.firstRespondedAt ? t.firstRespondedAt.toISOString() : null,
    resolvedAt: t.resolvedAt ? t.resolvedAt.toISOString() : null,
    responseMinutes,
    resolutionMinutes,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    messages: visibleMsgs,
  };
}

export async function listSupportTicketsForMember(userId: number): Promise<SupportTicketDto[]> {
  const ticketRows = await db
    .select()
    .from(supportTickets)
    .where(eq(supportTickets.userId, userId))
    .orderBy(desc(supportTickets.updatedAt))
    .limit(50);

  if (ticketRows.length === 0) return [];
  const ids = ticketRows.map((t) => t.id);
  const msgRows = await db
    .select()
    .from(supportTicketMessages)
    .where(inArray(supportTicketMessages.ticketId, ids))
    .orderBy(supportTicketMessages.createdAt);

  const byTicket = new Map<number, Array<typeof supportTicketMessages.$inferSelect>>();
  for (const m of msgRows) {
    const arr = byTicket.get(m.ticketId) || [];
    arr.push(m);
    byTicket.set(m.ticketId, arr);
  }

  return ticketRows.map((t) => formatTicketDto(t, byTicket.get(t.id) || [], false));
}

export async function listAllSupportTicketsForStaff(): Promise<{
  tickets: SupportTicketDto[];
  agents: Array<{ id: number; email: string; displayName: string | null; role: string }>;
}> {
  const [ticketRows, userRows] = await Promise.all([
    db.select().from(supportTickets).orderBy(desc(supportTickets.updatedAt)).limit(200),
    db.select().from(users).orderBy(users.email),
  ]);

  const ids = ticketRows.map((t) => t.id);
  const msgRows =
    ids.length > 0
      ? await db
          .select()
          .from(supportTicketMessages)
          .where(inArray(supportTicketMessages.ticketId, ids))
          .orderBy(supportTicketMessages.createdAt)
      : [];

  const byTicket = new Map<number, Array<typeof supportTicketMessages.$inferSelect>>();
  for (const m of msgRows) {
    const arr = byTicket.get(m.ticketId) || [];
    arr.push(m);
    byTicket.set(m.ticketId, arr);
  }

  const agents = userRows
    .map((u) => ({
      id: u.id,
      email: u.email,
      displayName: u.displayName,
      role: normalizeUserRole(u.role, u.email),
    }))
    .filter((u) => u.role === 'admin' || u.role === 'support');

  return {
    tickets: ticketRows.map((t) => formatTicketDto(t, byTicket.get(t.id) || [], true)),
    agents,
  };
}

export async function createSupportTicketRecord(params: {
  userId: number;
  userEmail: string;
  requesterName?: string;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  message: string;
  requestedDepartmentSlug?: string;
  sourceChannel?: 'portal' | 'crm' | 'chat';
}): Promise<SupportTicketDto> {
  const randSuffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  const ticketNumber = `QBX-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${randSuffix}`;

  const { resolveDepartmentAndAssigneeForTicket } = await import('./supportRoutingService.ts');
  const routing = await resolveDepartmentAndAssigneeForTicket({
    requestedDepartmentSlug: params.requestedDepartmentSlug,
    category: params.category,
    priority: params.priority,
    subject: params.subject,
    message: params.message,
  });

  const cleanMessage = params.message.trim().slice(0, 2500);
  const [created] = await db
    .insert(supportTickets)
    .values({
      ticketNumber,
      userId: params.userId,
      userEmail: params.userEmail,
      requesterName: (params.requesterName || params.userEmail.split('@')[0] || '').trim(),
      subject: params.subject.trim().slice(0, 140),
      category: params.category,
      priority: routing.priority,
      status: 'open',
      departmentSlug: routing.departmentSlug,
      departmentName: routing.departmentName,
      routedByRule: routing.routedByRule,
      routingMode: routing.routingMode,
      sourceChannel: params.sourceChannel || 'portal',
      lastMessagePreview: cleanMessage.slice(0, 140),
      unreadForUser: false,
      unreadForStaff: true,
      assignedAgentUserId: routing.assignedAgentUserId,
      assignedAgentEmail: routing.assignedAgentEmail,
    })
    .returning();

  const [firstMsg] = await db
    .insert(supportTicketMessages)
    .values({
      ticketId: created.id,
      authorUserId: params.userId,
      authorEmail: params.userEmail,
      authorRole: 'member',
      isInternalNote: false,
      message: cleanMessage,
    })
    .returning();

  return formatTicketDto(created, [firstMsg], false);
}

export async function addSupportTicketMessage(params: {
  ticketId: number;
  authorUserId: number;
  authorEmail: string;
  authorRole: string;
  isStaff: boolean;
  isInternalNote: boolean;
  message: string;
}): Promise<SupportTicketDto | null> {
  const [ticket] = await db
    .select()
    .from(supportTickets)
    .where(eq(supportTickets.id, params.ticketId))
    .limit(1);
  if (!ticket) return null;

  if (!params.isStaff && ticket.userId !== params.authorUserId) {
    return null;
  }

  const now = new Date();
  const cleanMsg = params.message.trim().slice(0, 2500);
  await db.insert(supportTicketMessages).values({
    ticketId: params.ticketId,
    authorUserId: params.authorUserId,
    authorEmail: params.authorEmail,
    authorRole: params.authorRole,
    isInternalNote: params.isStaff ? params.isInternalNote : false,
    message: cleanMsg,
  });

  const patch: Partial<typeof supportTickets.$inferInsert> = {
    updatedAt: now,
  };

  if (params.isStaff && !params.isInternalNote) {
    if (!ticket.firstRespondedAt) {
      patch.firstRespondedAt = now;
    }
    if (!ticket.assignedAgentUserId) {
      patch.assignedAgentUserId = params.authorUserId;
      patch.assignedAgentEmail = params.authorEmail;
    }
    if (ticket.status === 'open') {
      patch.status = 'waiting_user';
    }
    patch.lastMessagePreview = cleanMsg.slice(0, 140);
    patch.unreadForUser = true;
    patch.unreadForStaff = false;
  } else if (!params.isStaff) {
    if (ticket.status === 'waiting_user') {
      patch.status = 'open';
    }
    patch.lastMessagePreview = cleanMsg.slice(0, 140);
    patch.unreadForUser = false;
    patch.unreadForStaff = true;
  }

  const [updated] = await db
    .update(supportTickets)
    .set(patch)
    .where(eq(supportTickets.id, params.ticketId))
    .returning();

  const msgs = await db
    .select()
    .from(supportTicketMessages)
    .where(eq(supportTicketMessages.ticketId, params.ticketId))
    .orderBy(supportTicketMessages.createdAt);

  return formatTicketDto(updated, msgs, params.isStaff);
}

export async function updateSupportTicketMeta(params: {
  ticketId: number;
  status?: TicketStatus;
  priority?: TicketPriority;
  departmentSlug?: string;
  assignedAgentUserId?: number | null;
  actorUserId?: number;
  actorEmail: string;
}): Promise<SupportTicketDto | null> {
  const [ticket] = await db
    .select()
    .from(supportTickets)
    .where(eq(supportTickets.id, params.ticketId))
    .limit(1);
  if (!ticket) return null;

  const patch: Partial<typeof supportTickets.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (params.status) {
    patch.status = params.status;
    if (params.status === 'resolved' || params.status === 'closed') {
      patch.resolvedAt = ticket.resolvedAt || new Date();
      if (!ticket.firstRespondedAt) {
        patch.firstRespondedAt = new Date();
      }
      if (!ticket.assignedAgentUserId && params.actorUserId) {
        patch.assignedAgentUserId = params.actorUserId;
        patch.assignedAgentEmail = params.actorEmail;
      }
    } else if (params.status === 'open' || params.status === 'in_progress') {
      patch.resolvedAt = null;
    }
  }

  if (params.priority) {
    patch.priority = params.priority;
  }

  if (params.departmentSlug) {
    const { listDepartmentsAndRouting } = await import('./supportRoutingService.ts');
    const { departments } = await listDepartmentsAndRouting();
    const dept = departments.find((d) => d.slug === params.departmentSlug);
    if (dept) {
      patch.departmentSlug = dept.slug;
      patch.departmentName = dept.name;
      patch.routingMode = 'manual';
    }
  }

  if (params.assignedAgentUserId !== undefined) {
    if (params.assignedAgentUserId === null) {
      patch.assignedAgentUserId = null;
      patch.assignedAgentEmail = '';
    } else {
      const [agent] = await db
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(eq(users.id, params.assignedAgentUserId))
        .limit(1);
      if (agent) {
        patch.assignedAgentUserId = agent.id;
        patch.assignedAgentEmail = agent.email;
      }
    }
  }

  const [updated] = await db
    .update(supportTickets)
    .set(patch)
    .where(eq(supportTickets.id, params.ticketId))
    .returning();

  const msgs = await db
    .select()
    .from(supportTicketMessages)
    .where(eq(supportTicketMessages.ticketId, params.ticketId))
    .orderBy(supportTicketMessages.createdAt);

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'support_ticket_updated',
    target: updated.ticketNumber,
    details: `status=${updated.status}, priority=${updated.priority}, agent=${updated.assignedAgentEmail || 'unassigned'}`,
  });

  return formatTicketDto(updated, msgs, true);
}

// ── 2. Team Performance Analytics (Bar Charts + Agent SLA Scorecard) ─────────

export async function getTeamPerformanceMetrics(
  window: '7d' | '30d' | 'all' = '30d'
): Promise<TeamPerformanceDto> {
  const cutoff =
    window === '7d'
      ? new Date(Date.now() - 7 * 86_400_000)
      : window === '30d'
      ? new Date(Date.now() - 30 * 86_400_000)
      : null;

  const [allUsers, ticketRows, msgRows, noteRows] = await Promise.all([
    db.select().from(users),
    cutoff
      ? db.select().from(supportTickets).where(gte(supportTickets.createdAt, cutoff))
      : db.select().from(supportTickets),
    cutoff
      ? db.select().from(supportTicketMessages).where(gte(supportTicketMessages.createdAt, cutoff))
      : db.select().from(supportTicketMessages),
    cutoff
      ? db.select().from(supportNotes).where(gte(supportNotes.createdAt, cutoff))
      : db.select().from(supportNotes),
  ]);

  const staffUsers = allUsers
    .map((u) => ({
      id: u.id,
      email: u.email,
      displayName: u.displayName || u.email.split('@')[0],
      role: normalizeUserRole(u.role, u.email),
    }))
    .filter((u) => u.role === 'admin' || u.role === 'support');

  // Group messages by ticket for fallback first-response calculation
  const firstStaffMsgByTicket = new Map<number, { email: string; userId: number | null; at: Date }>();
  for (const m of msgRows) {
    if (!m.isInternalNote && (m.authorRole === 'admin' || m.authorRole === 'support')) {
      const existing = firstStaffMsgByTicket.get(m.ticketId);
      if (!existing || m.createdAt < existing.at) {
        firstStaffMsgByTicket.set(m.ticketId, {
          email: m.authorEmail,
          userId: m.authorUserId,
          at: m.createdAt,
        });
      }
    }
  }

  type Bucket = {
    agentUserId: number | null;
    agentEmail: string;
    agentName: string;
    role: string;
    responseMins: number[];
    resolutionHours: number[];
    slaHits: number;
    resolvedTickets: number;
    resolvedNotes: number;
    activeOpenTickets: number;
    activeInProgressTickets: number;
    openNotes: number;
  };

  const buckets = new Map<string, Bucket>();
  const ensureBucket = (key: string, meta: { id: number | null; email: string; name: string; role: string }) => {
    let b = buckets.get(key);
    if (!b) {
      b = {
        agentUserId: meta.id,
        agentEmail: meta.email,
        agentName: meta.name,
        role: meta.role,
        responseMins: [],
        resolutionHours: [],
        slaHits: 0,
        resolvedTickets: 0,
        resolvedNotes: 0,
        activeOpenTickets: 0,
        activeInProgressTickets: 0,
        openNotes: 0,
      };
      buckets.set(key, b);
    }
    return b;
  };

  for (const s of staffUsers) {
    ensureBucket(s.email.toLowerCase(), {
      id: s.id,
      email: s.email,
      name: s.displayName,
      role: s.role,
    });
  }

  const categoryMap = new Map<
    string,
    { openCount: number; resolvedCount: number; respMins: number[] }
  >();

  for (const t of ticketRows) {
    const firstMsg = firstStaffMsgByTicket.get(t.id);
    const agentEmail = t.assignedAgentEmail || firstMsg?.email || 'unassigned@queue';
    const agentId = t.assignedAgentUserId ?? firstMsg?.userId ?? null;
    const isUnassigned = !t.assignedAgentEmail && !firstMsg?.email;
    const key = isUnassigned ? '__unassigned__' : agentEmail.toLowerCase();

    const matchedStaff = staffUsers.find((s) => s.email.toLowerCase() === key);
    const b = ensureBucket(key, {
      id: agentId,
      email: isUnassigned ? 'Unassigned Queue' : agentEmail,
      name: isUnassigned ? 'Unassigned Queue' : matchedStaff?.displayName || agentEmail.split('@')[0],
      role: isUnassigned ? 'queue' : matchedStaff?.role || 'support',
    });

    const firstRespDate = t.firstRespondedAt || firstMsg?.at || null;
    const respMin = firstRespDate
      ? Math.max(1, (firstRespDate.getTime() - t.createdAt.getTime()) / 60_000)
      : null;

    if (respMin != null && !isUnassigned) {
      b.responseMins.push(respMin);
      if (respMin <= 120) b.slaHits += 1;
    }

    const isDone = t.status === 'resolved' || t.status === 'closed';
    if (isDone) {
      b.resolvedTickets += 1;
      const resEnd = t.resolvedAt || t.updatedAt;
      const resHr = Math.max(0.1, (resEnd.getTime() - t.createdAt.getTime()) / 3_600_000);
      b.resolutionHours.push(resHr);
    } else if (t.status === 'open') {
      b.activeOpenTickets += 1;
    } else {
      b.activeInProgressTickets += 1;
    }

    const cat = t.category || 'general';
    const catRow = categoryMap.get(cat) || { openCount: 0, resolvedCount: 0, respMins: [] };
    if (isDone) catRow.resolvedCount += 1;
    else catRow.openCount += 1;
    if (respMin != null) catRow.respMins.push(respMin);
    categoryMap.set(cat, catRow);
  }

  for (const n of noteRows) {
    const key = n.authorEmail.toLowerCase();
    const matchedStaff = staffUsers.find((s) => s.email.toLowerCase() === key);
    const b = ensureBucket(key, {
      id: n.authorUserId ?? null,
      email: n.authorEmail,
      name: matchedStaff?.displayName || n.authorEmail.split('@')[0],
      role: matchedStaff?.role || 'support',
    });

    if (n.status === 'resolved') {
      b.resolvedNotes += 1;
      const resHr = Math.max(0.1, (n.updatedAt.getTime() - n.createdAt.getTime()) / 3_600_000);
      b.resolutionHours.push(resHr);
    } else {
      b.openNotes += 1;
    }
  }

  const agents: AgentPerformanceMetricDto[] = Array.from(buckets.values())
    .map((b) => {
      const avgResponseMinutes =
        b.responseMins.length > 0
          ? Number((b.responseMins.reduce((a, v) => a + v, 0) / b.responseMins.length).toFixed(1))
          : 0;
      const avgResolutionHours =
        b.resolutionHours.length > 0
          ? Number(
              (b.resolutionHours.reduce((a, v) => a + v, 0) / b.resolutionHours.length).toFixed(1)
            )
          : 0;
      const slaWithin2hPct =
        b.responseMins.length > 0
          ? Math.round((b.slaHits / b.responseMins.length) * 100)
          : 100;
      const totalResolved = b.resolvedTickets + b.resolvedNotes;
      const activeWorkloadCount =
        b.activeOpenTickets + b.activeInProgressTickets + b.openNotes;

      return {
        agentUserId: b.agentUserId,
        agentEmail: b.agentEmail,
        agentName: b.agentName,
        role: b.role,
        avgResponseMinutes,
        avgResolutionHours,
        resolvedTickets: b.resolvedTickets,
        resolvedNotes: b.resolvedNotes,
        totalResolved,
        activeOpenTickets: b.activeOpenTickets,
        activeInProgressTickets: b.activeInProgressTickets,
        activeWorkloadCount,
        slaWithin2hPct,
      };
    })
    .sort((a, b) => b.totalResolved - a.totalResolved || b.activeWorkloadCount - a.activeWorkloadCount);

  const realAgents = agents.filter((a) => a.role !== 'queue');
  const allResp = realAgents.filter((a) => a.avgResponseMinutes > 0);
  const allRes = realAgents.filter((a) => a.avgResolutionHours > 0);

  return {
    window,
    summary: {
      totalAgents: realAgents.length,
      avgFirstResponseMinutes:
        allResp.length > 0
          ? Number(
              (allResp.reduce((s, a) => s + a.avgResponseMinutes, 0) / allResp.length).toFixed(1)
            )
          : 0,
      avgResolutionHours:
        allRes.length > 0
          ? Number(
              (allRes.reduce((s, a) => s + a.avgResolutionHours, 0) / allRes.length).toFixed(1)
            )
          : 0,
      totalResolvedItems: agents.reduce((s, a) => s + a.totalResolved, 0),
      totalActiveWorkload: agents.reduce((s, a) => s + a.activeWorkloadCount, 0),
      slaCompliancePct:
        allResp.length > 0
          ? Math.round(allResp.reduce((s, a) => s + a.slaWithin2hPct, 0) / allResp.length)
          : 100,
    },
    agents,
    categoryBreakdown: Array.from(categoryMap.entries()).map(([category, row]) => ({
      category,
      openCount: row.openCount,
      resolvedCount: row.resolvedCount,
      avgResponseMinutes:
        row.respMins.length > 0
          ? Number((row.respMins.reduce((s, v) => s + v, 0) / row.respMins.length).toFixed(1))
          : 0,
    })),
  };
}

// ── 3. Marketing Agency & Partner Rev-Share Hub ──────────────────────────────

export async function listMarketingAgenciesWithStats(): Promise<{
  agencies: MarketingAgencyDto[];
  payouts: AgencyPayoutDto[];
  payoutRequests: AgencyPayoutRequestDto[];
}> {
  await ensureAgencySchemaReady();
  const [
    agencyRows,
    payoutRows,
    crmRows,
    userRows,
    paymentRows,
    licenseKeyRows,
    redemptionRows,
    payoutRequests,
  ] = await Promise.all([
    db.select().from(marketingAgencies).orderBy(desc(marketingAgencies.createdAt)),
    db.select().from(agencyPayouts).orderBy(desc(agencyPayouts.createdAt)).limit(100),
    db.select().from(memberCrmMetadata),
    db.select().from(users),
    db.select().from(subscriptionPayments),
    db.select().from(agencyLicenseKeys),
    db.select().from(agencyLicenseRedemptions),
    adminListAgencyPayoutRequests().catch(() => [] as AgencyPayoutRequestDto[]),
  ]);

  const agencyById = new Map(agencyRows.map((a) => [a.id, a]));
  const crmAgencyByUser = new Map<number, number>();
  for (const c of crmRows) {
    if (c.agencyId) crmAgencyByUser.set(c.userId, c.agencyId);
  }

  const agencies: MarketingAgencyDto[] = agencyRows.map((a) => {
    const codeUpper = a.referralCode.toUpperCase();
    const couponUpper = a.couponCode.toUpperCase();

    const agRedemptions = redemptionRows.filter((r) => r.agencyId === a.id);
    const redeemedUserIds = new Set(agRedemptions.map((r) => r.userId));
    const matchedUsers = userRows.filter(
      (u) =>
        crmAgencyByUser.get(u.id) === a.id ||
        redeemedUserIds.has(u.id) ||
        (u.invitedByCode && u.invitedByCode.toUpperCase() === codeUpper)
    );
    const matchedUserIds = new Set(matchedUsers.map((u) => u.id));

    const matchedPayments = paymentRows.filter(
      (p) =>
        p.status === 'completed' &&
        (p.agencyId === a.id ||
          matchedUserIds.has(p.userId) ||
          (couponUpper && p.couponCode.toUpperCase() === couponUpper))
    );

    const grossSalesUsd = matchedPayments.reduce((s, p) => s + Number(p.amountUsd || 0), 0);
    const pendingPayoutUsd =
      payoutRows
        .filter((p) => p.agencyId === a.id && p.status !== 'paid')
        .reduce((s, p) => s + Number(p.totalPayoutUsd || 0), 0) +
      payoutRequests
        .filter((r) => r.agencyId === a.id && (r.status === 'requested' || r.status === 'approved'))
        .reduce((s, r) => s + Number(r.amountUsd || 0), 0);

    const mode = normalizePartnershipMode(a.partnershipMode);
    const allowedModes = normalizeAllowedModes(a.allowedModesJson, mode);
    const agKeys = licenseKeyRows.filter((k) => k.agencyId === a.id);

    return {
      id: a.id,
      name: a.name,
      contactName: a.contactName,
      contactEmail: a.contactEmail,
      websiteUrl: a.websiteUrl || '',
      marketingChannels: a.marketingChannels || '',
      partnershipMode: mode,
      allowedModes,
      offerType: a.offerType as AgencyOfferType,
      requestedCommissionPct: Number(a.requestedCommissionPct || 0),
      requestedRetainerUsd: Number(a.requestedRetainerUsd || 0),
      requestedLicensePriceUsd: Number(a.requestedLicensePriceUsd || 0),
      requestedTermsNote: a.requestedTermsNote || '',
      fixedCommissionPct: Number(a.fixedCommissionPct || a.commissionPct || 0),
      wholesaleDiscountPct: Number(a.wholesaleDiscountPct || 0),
      commissionPct: Number(a.fixedCommissionPct || a.commissionPct || 0),
      baseRetainerUsd: Number(a.baseRetainerUsd || 0),
      tailMonths: Number(a.tailMonths || 0),
      referralCode: a.referralCode,
      couponCode: a.couponCode,
      payoutMethod: a.payoutMethod as 'usdc' | 'bank' | 'wise',
      payoutAddress: a.payoutAddress,
      approvalStatus: (['pending_review', 'approved', 'rejected', 'suspended'].includes(
        a.approvalStatus
      )
        ? a.approvalStatus
        : 'approved') as AgencyApprovalStatus,
      adminDecisionNote: a.adminDecisionNote || '',
      licenseKeyQuota: Number(a.licenseKeyQuota || 0),
      licenseKeysUsedCount: agKeys.length,
      whiteLabelEnabled: Boolean(a.whiteLabelEnabled),
      whiteLabelSlug: a.whiteLabelSlug || '',
      whiteLabelBrandName: a.whiteLabelBrandName || a.name,
      clicksCount: Number(a.clicksCount || 0),
      status: a.status as 'active' | 'paused',
      notes: a.notes,
      attributedSignups: matchedUsers.length,
      paidConversions: matchedPayments.length,
      grossSalesUsd: Number(grossSalesUsd.toFixed(2)),
      pendingPayoutUsd: Number(pendingPayoutUsd.toFixed(2)),
      hasPortalPassword: Boolean(a.passwordHash),
      createdAt: a.createdAt.toISOString(),
      updatedAt: a.updatedAt.toISOString(),
    };
  });

  const payouts: AgencyPayoutDto[] = payoutRows.map((p) => {
    const ag = agencyById.get(p.agencyId);
    return {
      id: p.id,
      agencyId: p.agencyId,
      agencyName: ag?.name || `Agency #${p.agencyId}`,
      offerType: (ag?.offerType || 'offer_b_net') as AgencyOfferType,
      periodMonth: p.periodMonth,
      attributedSignups: p.attributedSignups,
      paidConversions: p.paidConversions,
      grossSalesUsd: Number(p.grossSalesUsd || 0),
      refundsUsd: Number(p.refundsUsd || 0),
      netProfitUsd: Number(p.netProfitUsd || 0),
      commissionUsd: Number(p.commissionUsd || 0),
      retainerUsd: Number(p.retainerUsd || 0),
      totalPayoutUsd: Number(p.totalPayoutUsd || 0),
      status: p.status as 'pending' | 'approved' | 'paid',
      txReference: p.txReference,
      paidAt: p.paidAt ? p.paidAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    };
  });

  return { agencies, payouts, payoutRequests };
}

export async function createMarketingAgencyRecord(params: {
  name: string;
  contactName: string;
  contactEmail: string;
  offerType: AgencyOfferType;
  partnershipMode?: AgencyPartnershipMode;
  allowedModes?: AgencyPartnershipMode[];
  commissionPct: number;
  baseRetainerUsd: number;
  tailMonths: number;
  licenseKeyQuota?: number;
  wholesaleDiscountPct?: number;
  whiteLabelEnabled?: boolean;
  referralCode?: string;
  couponCode?: string;
  payoutMethod: 'usdc' | 'bank' | 'wise';
  payoutAddress: string;
  notes?: string;
  actorUserId?: number;
  actorEmail: string;
}) {
  await ensureAgencySchemaReady();
  const cleanCode =
    params.referralCode?.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') ||
    `AGY-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const fixedPct = Math.min(80, Math.max(0, Number(params.commissionPct) || 0));
  const mode = normalizePartnershipMode(params.partnershipMode);
  const allowedModes = normalizeAllowedModes(params.allowedModes, mode);

  const [created] = await db
    .insert(marketingAgencies)
    .values({
      name: params.name.trim().slice(0, 80),
      contactName: params.contactName.trim().slice(0, 80),
      contactEmail: params.contactEmail.trim().toLowerCase().slice(0, 120),
      partnershipMode: mode,
      allowedModesJson: allowedModes,
      offerType: params.offerType,
      fixedCommissionPct: fixedPct,
      commissionPct: fixedPct,
      wholesaleDiscountPct: Math.min(80, Math.max(0, Number(params.wholesaleDiscountPct || 0))),
      baseRetainerUsd: Math.max(0, Number(params.baseRetainerUsd) || 0),
      tailMonths: Math.min(60, Math.max(0, Math.round(Number(params.tailMonths) || 0))),
      licenseKeyQuota: Math.max(0, Math.min(10000, Math.round(Number(params.licenseKeyQuota ?? 50)))),
      whiteLabelEnabled: Boolean(
        params.whiteLabelEnabled ?? (allowedModes.includes('white_label') || allowedModes.includes('hybrid'))
      ),
      whiteLabelSlug: `${params.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20)}-${crypto.randomBytes(2).toString('hex')}`,
      whiteLabelBrandName: params.name.trim().slice(0, 80),
      approvalStatus: 'approved',
      reviewedByEmail: params.actorEmail,
      reviewedAt: new Date(),
      referralCode: cleanCode,
      couponCode: (params.couponCode || '').trim().toUpperCase().slice(0, 40),
      payoutMethod: params.payoutMethod,
      payoutAddress: params.payoutAddress.trim().slice(0, 200),
      status: 'active',
      notes: (params.notes || '').trim().slice(0, 500),
    })
    .returning();

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'agency_created',
    target: created.name,
    details: `offer=${created.offerType}, mode=${mode}, commission=${created.commissionPct}%, code=${created.referralCode}`,
  });

  return created;
}

export async function updateMarketingAgencyRecord(
  agencyId: number,
  patch: Partial<{
    offerType: AgencyOfferType;
    partnershipMode: AgencyPartnershipMode;
    allowedModes: AgencyPartnershipMode[];
    commissionPct: number;
    fixedCommissionPct: number;
    wholesaleDiscountPct: number;
    baseRetainerUsd: number;
    tailMonths: number;
    licenseKeyQuota: number;
    whiteLabelEnabled: boolean;
    approvalStatus: AgencyApprovalStatus;
    adminDecisionNote: string;
    status: 'active' | 'paused';
    payoutMethod: 'usdc' | 'bank' | 'wise';
    payoutAddress: string;
    couponCode: string;
    notes: string;
  }>,
  actor: { userId?: number; email: string }
) {
  await ensureAgencySchemaReady();
  const updateObj: Partial<typeof marketingAgencies.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.offerType) updateObj.offerType = patch.offerType;
  if (patch.partnershipMode) updateObj.partnershipMode = normalizePartnershipMode(patch.partnershipMode);
  if (patch.allowedModes) {
    updateObj.allowedModesJson = normalizeAllowedModes(
      patch.allowedModes,
      normalizePartnershipMode(updateObj.partnershipMode || 'hybrid')
    );
  }
  const nextPct = patch.fixedCommissionPct ?? patch.commissionPct;
  if (nextPct !== undefined) {
    const clamped = Math.min(80, Math.max(0, Number(nextPct)));
    updateObj.commissionPct = clamped;
    updateObj.fixedCommissionPct = clamped;
  }
  if (patch.wholesaleDiscountPct !== undefined) {
    updateObj.wholesaleDiscountPct = Math.min(80, Math.max(0, Number(patch.wholesaleDiscountPct)));
  }
  if (patch.baseRetainerUsd !== undefined)
    updateObj.baseRetainerUsd = Math.max(0, Number(patch.baseRetainerUsd));
  if (patch.tailMonths !== undefined)
    updateObj.tailMonths = Math.min(60, Math.max(0, Math.round(Number(patch.tailMonths))));
  if (patch.licenseKeyQuota !== undefined) {
    updateObj.licenseKeyQuota = Math.max(0, Math.min(10000, Math.round(Number(patch.licenseKeyQuota))));
  }
  if (typeof patch.whiteLabelEnabled === 'boolean') {
    updateObj.whiteLabelEnabled = patch.whiteLabelEnabled;
  }
  if (patch.approvalStatus) {
    updateObj.approvalStatus = patch.approvalStatus;
    updateObj.reviewedByEmail = actor.email;
    updateObj.reviewedAt = new Date();
  }
  if (patch.adminDecisionNote !== undefined) {
    updateObj.adminDecisionNote = patch.adminDecisionNote.trim().slice(0, 500);
  }
  if (patch.status) updateObj.status = patch.status;
  if (patch.payoutMethod) updateObj.payoutMethod = patch.payoutMethod;
  if (patch.payoutAddress !== undefined) updateObj.payoutAddress = patch.payoutAddress.trim();
  if (patch.couponCode !== undefined) updateObj.couponCode = patch.couponCode.trim().toUpperCase();
  if (patch.notes !== undefined) updateObj.notes = patch.notes.trim().slice(0, 500);

  const [updated] = await db
    .update(marketingAgencies)
    .set(updateObj)
    .where(eq(marketingAgencies.id, agencyId))
    .returning();
  if (!updated) return null;

  await recordAdminAuditLog({
    actorUserId: actor.userId,
    actorEmail: actor.email,
    action: 'agency_updated',
    target: updated.name,
    details: `offer=${updated.offerType}, fixedCommission=${updated.fixedCommissionPct}%, status=${updated.status}, approval=${updated.approvalStatus}`,
  });

  return updated;
}

export async function generateAgencyMonthlyPayout(params: {
  agencyId: number;
  periodMonth: string;
  grossSalesOverride?: number;
  refundsOverride?: number;
  infraFeePct?: number;
  actorUserId?: number;
  actorEmail: string;
}) {
  const [agency] = await db
    .select()
    .from(marketingAgencies)
    .where(eq(marketingAgencies.id, params.agencyId))
    .limit(1);
  if (!agency) return null;

  const [crmRows, userRows, paymentRows] = await Promise.all([
    db.select().from(memberCrmMetadata),
    db.select().from(users),
    db.select().from(subscriptionPayments),
  ]);

  const codeUpper = agency.referralCode.toUpperCase();
  const couponUpper = agency.couponCode.toUpperCase();
  const crmUserIds = new Set(crmRows.filter((c) => c.agencyId === agency.id).map((c) => c.userId));

  const matchedUsers = userRows.filter(
    (u) =>
      crmUserIds.has(u.id) || (u.invitedByCode && u.invitedByCode.toUpperCase() === codeUpper)
  );
  const matchedUserIds = new Set(matchedUsers.map((u) => u.id));

  const periodPayments = paymentRows.filter((p) => {
    const ym = p.createdAt.toISOString().slice(0, 7);
    const matchesPeriod = !params.periodMonth || ym === params.periodMonth;
    const matchesAgency =
      p.agencyId === agency.id ||
      matchedUserIds.has(p.userId) ||
      (couponUpper && p.couponCode.toUpperCase() === couponUpper);
    return matchesPeriod && matchesAgency;
  });

  const computedGross = periodPayments
    .filter((p) => p.status === 'completed')
    .reduce((s, p) => s + Number(p.amountUsd || 0), 0);
  const computedRefunds = periodPayments
    .filter((p) => p.status === 'refunded')
    .reduce((s, p) => s + Number(p.amountUsd || 0), 0);

  const grossSalesUsd =
    params.grossSalesOverride !== undefined && Number.isFinite(params.grossSalesOverride)
      ? Math.max(0, Number(params.grossSalesOverride))
      : Number(computedGross.toFixed(2));
  const refundsUsd =
    params.refundsOverride !== undefined && Number.isFinite(params.refundsOverride)
      ? Math.max(0, Number(params.refundsOverride))
      : Number(computedRefunds.toFixed(2));

  // Net Profit subtracts refunds + ~16% Stripe/AI/Cloud COGS baseline (customizable via infraFeePct)
  const feePct = Math.min(40, Math.max(0, Number(params.infraFeePct ?? 16)));
  const netProfitUsd = Math.max(
    0,
    Number(((grossSalesUsd - refundsUsd) * (1 - feePct / 100)).toFixed(2))
  );

  let effectivePct = Number(agency.commissionPct || 35);
  if (agency.offerType === 'offer_d_tiered') {
    const conv = periodPayments.filter((p) => p.status === 'completed').length;
    effectivePct = conv >= 150 ? 40 : conv >= 50 ? 32 : 25;
  }

  const basisUsd =
    agency.offerType === 'offer_a_gross'
      ? Math.max(0, grossSalesUsd - refundsUsd)
      : netProfitUsd;
  const commissionUsd = Number(((basisUsd * effectivePct) / 100).toFixed(2));
  const retainerUsd = Number(agency.baseRetainerUsd || 0);
  const totalPayoutUsd = Number((commissionUsd + retainerUsd).toFixed(2));

  const [created] = await db
    .insert(agencyPayouts)
    .values({
      agencyId: agency.id,
      periodMonth: params.periodMonth || new Date().toISOString().slice(0, 7),
      attributedSignups: matchedUsers.length,
      paidConversions: periodPayments.filter((p) => p.status === 'completed').length,
      grossSalesUsd,
      refundsUsd,
      netProfitUsd,
      commissionUsd,
      retainerUsd,
      totalPayoutUsd,
      status: 'pending',
    })
    .returning();

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'agency_payout_generated',
    target: `${agency.name} (${created.periodMonth})`,
    details: `gross=$${grossSalesUsd}, payout=$${totalPayoutUsd} (${agency.offerType} @ ${effectivePct}%)`,
  });

  return created;
}

export async function updateAgencyPayoutStatus(params: {
  payoutId: number;
  status: 'pending' | 'approved' | 'paid';
  txReference?: string;
  actorUserId?: number;
  actorEmail: string;
}) {
  const [updated] = await db
    .update(agencyPayouts)
    .set({
      status: params.status,
      txReference: params.txReference !== undefined ? params.txReference.trim().slice(0, 120) : undefined,
      paidAt: params.status === 'paid' ? new Date() : null,
    })
    .where(eq(agencyPayouts.id, params.payoutId))
    .returning();
  if (!updated) return null;

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'agency_payout_status',
    target: `payout#${updated.id}`,
    details: `status=${updated.status}, amount=$${updated.totalPayoutUsd}, ref=${updated.txReference || 'none'}`,
  });

  return updated;
}

// ── 4. Unified Billing Ledger, Refunds, Comp Days & Member Invoices ──────────

function makeInvoiceNumber(id: number, createdAt: Date): string {
  const ym = createdAt.toISOString().slice(0, 7).replace('-', '');
  return `INV-${ym}-${String(id).padStart(5, '0')}`;
}

function serializeBillingLedgerRecord(
  p: typeof subscriptionPayments.$inferSelect,
  u?: typeof users.$inferSelect,
  ag?: typeof marketingAgencies.$inferSelect
): BillingLedgerRecordDto {
  return {
    id: p.id,
    invoiceNumber: p.invoiceNumber || makeInvoiceNumber(p.id, p.createdAt),
    userId: p.userId,
    userEmail: u?.email || `user#${p.userId}`,
    userDisplayName: u?.displayName || null,
    packageSlug: p.packageSlug,
    billingCycle: p.billingCycle,
    paymentMethod: p.paymentMethod,
    paymentChannel: p.paymentChannel || '',
    network: p.network || '',
    senderWalletOrPayer: p.senderWalletOrPayer || '',
    proofNote: p.proofNote || '',
    rejectionReason: p.rejectionReason || '',
    amountUsd: Number(p.amountUsd || 0),
    txOrSessionRef: p.txOrSessionRef,
    status: p.status as BillingLedgerRecordDto['status'],
    couponCode: p.couponCode || '',
    agencyId: p.agencyId ?? null,
    agencyName: ag?.name || null,
    refundReason: p.refundReason || '',
    refundedAt: p.refundedAt ? p.refundedAt.toISOString() : null,
    grantedUntil: p.grantedUntil ? p.grantedUntil.toISOString() : null,
    authorizedByName: p.authorizedByName || '',
    authorizedByTitle: p.authorizedByTitle || '',
    authorizedByDepartment: p.authorizedByDepartment || '',
    authorizedByEmail: p.authorizedByEmail || '',
    authorizedByEmployeeCode: p.authorizedByEmployeeCode || '',
    authorizedSignatureDataUrl: p.authorizedSignatureDataUrl || '',
    authorizedAt: p.authorizedAt ? p.authorizedAt.toISOString() : null,
    createdAt: p.createdAt.toISOString(),
  };
}

function sanitizeLedgerSignatureDataUrl(input: string | null | undefined): string {
  const raw = typeof input === 'string' ? input.trim() : '';
  if (!raw || raw.length > 180_000) return '';
  if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(raw)) return '';
  return raw;
}

export async function getBillingLedgerSummary(
  statusFilter?: string
): Promise<BillingLedgerSummaryDto> {
  const [paymentRows, userRows, agencyRows] = await Promise.all([
    db.select().from(subscriptionPayments).orderBy(desc(subscriptionPayments.createdAt)).limit(250),
    db.select().from(users),
    db.select().from(marketingAgencies),
  ]);

  const userMap = new Map(userRows.map((u) => [u.id, u]));
  const agencyMap = new Map(agencyRows.map((a) => [a.id, a]));

  const allRecords: BillingLedgerRecordDto[] = paymentRows.map((p) =>
    serializeBillingLedgerRecord(p, userMap.get(p.userId), p.agencyId ? agencyMap.get(p.agencyId) : undefined)
  );

  const completed = allRecords.filter((r) => r.status === 'completed');
  const refunded = allRecords.filter((r) => r.status === 'refunded');
  const pending = allRecords.filter((r) => r.status === 'pending');

  const grossVolumeUsd = completed.reduce((s, r) => s + r.amountUsd, 0) + refunded.reduce((s, r) => s + r.amountUsd, 0);
  const refundedUsd = refunded.reduce((s, r) => s + r.amountUsd, 0);
  const netCollectedUsd = completed.reduce((s, r) => s + r.amountUsd, 0);

  const filtered =
    statusFilter && statusFilter !== 'all'
      ? allRecords.filter((r) => r.status === statusFilter)
      : allRecords;

  return {
    grossVolumeUsd: Number(grossVolumeUsd.toFixed(2)),
    netCollectedUsd: Number(netCollectedUsd.toFixed(2)),
    refundedUsd: Number(refundedUsd.toFixed(2)),
    pendingCount: pending.length,
    completedCount: completed.length,
    refundedCount: refunded.length,
    records: filtered,
  };
}

export async function listMemberInvoices(userId: number): Promise<BillingLedgerRecordDto[]> {
  const [rows, [u]] = await Promise.all([
    db
      .select()
      .from(subscriptionPayments)
      .where(eq(subscriptionPayments.userId, userId))
      .orderBy(desc(subscriptionPayments.createdAt))
      .limit(50),
    db.select().from(users).where(eq(users.id, userId)).limit(1),
  ]);

  return rows.map((p) => serializeBillingLedgerRecord(p, u));
}

export async function assignBillingInvoiceSignatory(params: {
  paymentId: number;
  signatoryId?: number;
  authorizedByName?: string;
  authorizedByTitle?: string;
  authorizedByDepartment?: string;
  authorizedByEmail?: string;
  authorizedByEmployeeCode?: string;
  authorizedSignatureDataUrl?: string;
  actorUserId?: number;
  actorEmail: string;
}): Promise<BillingLedgerRecordDto | null> {
  const [payment] = await db
    .select()
    .from(subscriptionPayments)
    .where(eq(subscriptionPayments.id, params.paymentId))
    .limit(1);
  if (!payment) return null;

  let nextName = (params.authorizedByName || '').trim();
  let nextTitle = (params.authorizedByTitle || '').trim();
  let nextDept = (params.authorizedByDepartment || '').trim();
  let nextEmail = (params.authorizedByEmail || '').trim();
  let nextCode = (params.authorizedByEmployeeCode || '').trim();
  let nextSig = '';

  if (params.signatoryId && params.signatoryId > 0) {
    const [sig] = await db
      .select()
      .from(authorizedSignatories)
      .where(eq(authorizedSignatories.id, params.signatoryId))
      .limit(1);
    if (!sig) {
      throw new Error('Selected authorized signatory profile not found.');
    }
    nextName = nextName || sig.fullName;
    nextTitle = nextTitle || sig.designation;
    nextDept = nextDept || sig.department;
    nextEmail = nextEmail || sig.email;
    nextCode = nextCode || sig.employeeCode;
    nextSig = sanitizeLedgerSignatureDataUrl(
      params.authorizedSignatureDataUrl || sig.signatureDataUrl
    );
  } else {
    const rawSig = (params.authorizedSignatureDataUrl || '').trim();
    nextSig = sanitizeLedgerSignatureDataUrl(rawSig);
    if (rawSig && !nextSig) {
      throw new Error('Signature image must be a valid PNG or JPEG under 180 KB.');
    }
  }

  if (!nextName || !nextTitle) {
    throw new Error('Authorizer full name and designation are required.');
  }

  const now = new Date();
  const [updated] = await db
    .update(subscriptionPayments)
    .set({
      invoiceNumber: payment.invoiceNumber || makeInvoiceNumber(payment.id, payment.createdAt),
      authorizedByName: nextName,
      authorizedByTitle: nextTitle,
      authorizedByDepartment: nextDept,
      authorizedByEmail: nextEmail || params.actorEmail,
      authorizedByEmployeeCode: nextCode,
      authorizedSignatureDataUrl: nextSig,
      authorizedAt: now,
    })
    .where(eq(subscriptionPayments.id, params.paymentId))
    .returning();

  const [[u], ag] = await Promise.all([
    db.select().from(users).where(eq(users.id, updated.userId)).limit(1),
    updated.agencyId
      ? db.select().from(marketingAgencies).where(eq(marketingAgencies.id, updated.agencyId)).limit(1).then((r) => r[0])
      : Promise.resolve(undefined),
  ]);

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'billing_authorize_signatory',
    target: updated.invoiceNumber || `pay#${updated.id}`,
    details: `Authorized by ${nextName} (${nextTitle})${nextCode ? ` [${nextCode}]` : ''}`,
  });

  return serializeBillingLedgerRecord(updated, u, ag);
}

export async function updateBillingPaymentStatus(params: {
  paymentId: number;
  action: 'refund' | 'approve' | 'reject' | 'void';
  reason?: string;
  downgradeToFree?: boolean;
  actorUserId?: number;
  actorEmail: string;
  appOrigin?: string;
}) {
  const [payment] = await db
    .select()
    .from(subscriptionPayments)
    .where(eq(subscriptionPayments.id, params.paymentId))
    .limit(1);
  if (!payment) return null;

  const now = new Date();
  let nextStatus: BillingLedgerRecordDto['status'] = 'completed';
  if (params.action === 'refund') nextStatus = 'refunded';
  else if (params.action === 'reject') nextStatus = 'failed';
  else if (params.action === 'void') nextStatus = 'void';

  let authPatch: Partial<typeof subscriptionPayments.$inferInsert> = {};
  if (params.action === 'approve' && !payment.authorizedByName) {
    const [matchedSig] = await db
      .select()
      .from(authorizedSignatories)
      .where(eq(authorizedSignatories.email, params.actorEmail))
      .limit(1);
    const sigRow =
      matchedSig ||
      (
        await db
          .select()
          .from(authorizedSignatories)
          .orderBy(desc(authorizedSignatories.isDefault), authorizedSignatories.id)
          .limit(1)
      )[0];
    if (sigRow) {
      authPatch = {
        authorizedByName: sigRow.fullName,
        authorizedByTitle: sigRow.designation,
        authorizedByDepartment: sigRow.department,
        authorizedByEmail: sigRow.email || params.actorEmail,
        authorizedByEmployeeCode: sigRow.employeeCode,
        authorizedSignatureDataUrl: sanitizeLedgerSignatureDataUrl(sigRow.signatureDataUrl),
        authorizedAt: now,
      };
    }
  }

  const [targetUser] = await db
    .select()
    .from(users)
    .where(eq(users.id, payment.userId))
    .limit(1);

  const durationDays = payment.billingCycle === 'annual' ? 365 : 30;
  const baseExpiryMs =
    targetUser?.subscriptionExpiresAt && targetUser.subscriptionExpiresAt.getTime() > Date.now()
      ? targetUser.subscriptionExpiresAt.getTime()
      : Date.now();
  const computedGrantedUntil =
    params.action === 'approve'
      ? payment.grantedUntil || new Date(baseExpiryMs + durationDays * 86_400_000)
      : payment.grantedUntil;

  const cleanReason = (params.reason || '').trim().slice(0, 240);

  const [updated] = await db
    .update(subscriptionPayments)
    .set({
      status: nextStatus,
      refundReason:
        params.action === 'refund' || params.action === 'void'
          ? cleanReason || `Admin ${params.action}`
          : '',
      rejectionReason:
        params.action === 'reject'
          ? cleanReason || 'Payment proof could not be verified'
          : params.action === 'approve'
          ? ''
          : payment.rejectionReason,
      refundedAt: params.action === 'refund' ? now : null,
      invoiceNumber: payment.invoiceNumber || makeInvoiceNumber(payment.id, payment.createdAt),
      grantedUntil: computedGrantedUntil,
      ...authPatch,
    })
    .where(eq(subscriptionPayments.id, params.paymentId))
    .returning();

  if (params.action === 'approve') {
    await db
      .update(users)
      .set({
        packageSlug: payment.packageSlug,
        subscriptionExpiresAt:
          computedGrantedUntil || new Date(Date.now() + durationDays * 86_400_000),
      })
      .where(eq(users.id, payment.userId));

    await db
      .update(upgradeRequests)
      .set({ status: 'approved', reviewedAt: now })
      .where(and(eq(upgradeRequests.userId, payment.userId), eq(upgradeRequests.status, 'pending')));

    if (targetUser && isValidEmail(targetUser.email) && payment.packageSlug && payment.packageSlug !== 'free') {
      sendAutoPaymentLoginDetailsEmail({
        buyerEmail: targetUser.email,
        buyerName: targetUser.displayName || undefined,
        orderRef: updated.invoiceNumber || `PAY-${updated.id}`,
        packageSlug: payment.packageSlug,
        billingCycle: payment.billingCycle === 'annual' ? 'annual' : 'monthly',
        amountUsd: Number(updated.amountUsd || 0),
        paymentChannel: updated.paymentChannel || updated.paymentMethod || 'Manual Payment Approved',
        txOrSessionRef: updated.txOrSessionRef || updated.invoiceNumber || `PAY-${updated.id}`,
        grantedUntil: computedGrantedUntil || new Date(Date.now() + durationDays * 86_400_000),
        appOrigin: params.appOrigin || process.env.APP_URL?.trim() || 'https://qubrix.app',
      }).catch(() => {});
    }

    // Non-blocking subscriber affiliate commission accrual on approved paid invoice
    if (Number(updated.amountUsd || 0) > 0 && payment.packageSlug && payment.packageSlug !== 'free' && payment.paymentMethod !== 'affiliate_wallet') {
      try {
        const { recordSubscriberReferralCommission } = await import('./subscriberAffiliateService.ts');
        await recordSubscriberReferralCommission({
          buyerUserId: payment.userId,
          amountUsd: Number(updated.amountUsd || 0),
          packageSlug: payment.packageSlug,
          billingCycle: payment.billingCycle === 'annual' ? 'annual' : 'monthly',
          txOrSessionRef: updated.txOrSessionRef || updated.invoiceNumber || `PAY-${updated.id}`,
        });
      } catch (affErr) {
        console.warn('Non-blocking manual billing affiliate commission failed:', affErr);
      }
    }
  } else if (params.action === 'reject') {
    await db
      .update(upgradeRequests)
      .set({ status: 'declined', reviewedAt: now })
      .where(and(eq(upgradeRequests.userId, payment.userId), eq(upgradeRequests.status, 'pending')));
  } else if (params.action === 'refund' && params.downgradeToFree !== false) {
    await db
      .update(users)
      .set({ packageSlug: 'free', subscriptionExpiresAt: null })
      .where(eq(users.id, payment.userId));
  }

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: `billing_${params.action}`,
    target: updated.invoiceNumber || `pay#${updated.id}`,
    details: `user#${updated.userId}, amount=$${updated.amountUsd}, status=${updated.status}${cleanReason ? `, reason=${cleanReason}` : ''}`,
  });

  return updated;
}

export async function grantMemberCompExtension(params: {
  userId: number;
  packageSlug: 'pro' | 'vip';
  days: number;
  reason?: string;
  actorUserId?: number;
  actorEmail: string;
}) {
  const [userRow] = await db.select().from(users).where(eq(users.id, params.userId)).limit(1);
  if (!userRow) return null;

  const safeDays = Math.min(3650, Math.max(1, Math.round(params.days)));
  const baseMs =
    userRow.subscriptionExpiresAt && userRow.subscriptionExpiresAt.getTime() > Date.now()
      ? userRow.subscriptionExpiresAt.getTime()
      : Date.now();
  const grantedUntil = new Date(baseMs + safeDays * 86_400_000);

  const [matchedSig] = await db
    .select()
    .from(authorizedSignatories)
    .where(eq(authorizedSignatories.email, params.actorEmail))
    .limit(1);
  const sigRow =
    matchedSig ||
    (
      await db
        .select()
        .from(authorizedSignatories)
        .orderBy(desc(authorizedSignatories.isDefault), authorizedSignatories.id)
        .limit(1)
    )[0];

  await db
    .update(users)
    .set({ packageSlug: params.packageSlug, subscriptionExpiresAt: grantedUntil })
    .where(eq(users.id, params.userId));

  const [payment] = await db
    .insert(subscriptionPayments)
    .values({
      userId: params.userId,
      packageSlug: params.packageSlug,
      billingCycle: safeDays >= 300 ? 'annual' : 'monthly',
      paymentMethod: 'comp_grant',
      amountUsd: 0,
      txOrSessionRef: `COMP-${Date.now()}`,
      status: 'completed',
      grantedUntil,
      refundReason: (params.reason || 'Admin courtesy extension').slice(0, 200),
      authorizedByName: sigRow?.fullName || '',
      authorizedByTitle: sigRow?.designation || '',
      authorizedByDepartment: sigRow?.department || '',
      authorizedByEmail: sigRow?.email || params.actorEmail,
      authorizedByEmployeeCode: sigRow?.employeeCode || '',
      authorizedSignatureDataUrl: sanitizeLedgerSignatureDataUrl(sigRow?.signatureDataUrl),
      authorizedAt: new Date(),
    })
    .returning();

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'billing_comp_grant',
    target: userRow.email,
    details: `Granted ${safeDays}d of ${params.packageSlug.toUpperCase()} (${params.reason || 'courtesy'})`,
  });

  return { payment, grantedUntil: grantedUntil.toISOString() };
}

// ── 5. Announcements & In-App Changelog ──────────────────────────────────────

export async function listAnnouncements(onlyActiveForAudience?: string): Promise<AnnouncementDto[]> {
  const rows = await db.select().from(announcements).orderBy(desc(announcements.createdAt)).limit(60);
  const mapped: AnnouncementDto[] = rows.map((r) => ({
    id: r.id,
    title: r.title,
    message: r.message,
    type: r.type as AnnouncementDto['type'],
    severity: r.severity as AnnouncementDto['severity'],
    targetAudience: r.targetAudience as AnnouncementDto['targetAudience'],
    versionTag: r.versionTag,
    isActive: r.isActive,
    dismissible: r.dismissible,
    createdByEmail: r.createdByEmail,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));

  if (!onlyActiveForAudience) return mapped;
  return mapped.filter((a) => {
    if (!a.isActive) return false;
    if (a.targetAudience === 'all') return true;
    return a.targetAudience === onlyActiveForAudience;
  });
}

export async function createAnnouncementRecord(params: {
  title: string;
  message: string;
  type: AnnouncementDto['type'];
  severity: AnnouncementDto['severity'];
  targetAudience: AnnouncementDto['targetAudience'];
  versionTag?: string;
  dismissible?: boolean;
  actorUserId?: number;
  actorEmail: string;
}) {
  const [created] = await db
    .insert(announcements)
    .values({
      title: params.title.trim().slice(0, 120),
      message: params.message.trim().slice(0, 1000),
      type: params.type,
      severity: params.severity,
      targetAudience: params.targetAudience,
      versionTag: (params.versionTag || '').trim().slice(0, 32),
      isActive: true,
      dismissible: params.dismissible !== false,
      createdByEmail: params.actorEmail,
    })
    .returning();

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'announcement_created',
    target: created.title,
    details: `type=${created.type}, audience=${created.targetAudience}, severity=${created.severity}`,
  });

  return created;
}

export async function updateAnnouncementRecord(
  id: number,
  patch: Partial<{ isActive: boolean; title: string; message: string }>,
  actor: { userId?: number; email: string }
) {
  const updateObj: Partial<typeof announcements.$inferInsert> = { updatedAt: new Date() };
  if (patch.isActive !== undefined) updateObj.isActive = Boolean(patch.isActive);
  if (patch.title !== undefined) updateObj.title = patch.title.trim().slice(0, 120);
  if (patch.message !== undefined) updateObj.message = patch.message.trim().slice(0, 1000);

  const [updated] = await db
    .update(announcements)
    .set(updateObj)
    .where(eq(announcements.id, id))
    .returning();
  if (!updated) return null;

  await recordAdminAuditLog({
    actorUserId: actor.userId,
    actorEmail: actor.email,
    action: 'announcement_updated',
    target: updated.title,
    details: `active=${updated.isActive}`,
  });

  return updated;
}

export async function deleteAnnouncementRecord(
  id: number,
  actor: { userId?: number; email: string }
) {
  const [deleted] = await db.delete(announcements).where(eq(announcements.id, id)).returning();
  if (!deleted) return false;
  await recordAdminAuditLog({
    actorUserId: actor.userId,
    actorEmail: actor.email,
    action: 'announcement_deleted',
    target: deleted.title,
    details: `Deleted announcement #${id}`,
  });
  return true;
}

// ── 6. Member CRM, Funnel & Retention Console ────────────────────────────────

export async function getCrmOverview(): Promise<CrmOverviewDto> {
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000);

  const [userRows, crmRows, agencyRows, alertCounts, watchlistCounts, aiCounts] = await Promise.all([
    db.select().from(users).orderBy(desc(users.lastActiveAt)),
    db.select().from(memberCrmMetadata),
    db.select().from(marketingAgencies),
    db.select({ userId: alerts.userId, count: sql<number>`count(*)::int` }).from(alerts).groupBy(alerts.userId),
    db.select({ userId: watchlists.userId, count: sql<number>`count(*)::int` }).from(watchlists).groupBy(watchlists.userId),
    db
      .select({ userId: apiUsageLogs.userId, count: sql<number>`count(*)::int` })
      .from(apiUsageLogs)
      .where(gte(apiUsageLogs.createdAt, todayStart))
      .groupBy(apiUsageLogs.userId),
  ]);

  const crmMap = new Map(crmRows.map((c) => [c.userId, c]));
  const agencyMap = new Map(agencyRows.map((a) => [a.id, a]));
  const alertMap = new Map(alertCounts.map((r) => [r.userId, r.count]));
  const watchMap = new Map(watchlistCounts.map((r) => [r.userId, r.count]));
  const aiMap = new Map(aiCounts.filter((r) => r.userId != null).map((r) => [r.userId as number, r.count]));

  const nowMs = Date.now();
  const members: CrmMemberRecordDto[] = userRows.map((u) => {
    const crm = crmMap.get(u.id);
    const ag = crm?.agencyId ? agencyMap.get(crm.agencyId) : undefined;
    const daysInactive = Math.max(0, Math.floor((nowMs - u.lastActiveAt.getTime()) / 86_400_000));
    const isAtRisk = !u.isSuspended && daysInactive >= 14;
    const tags = Array.isArray(crm?.tags) ? (crm!.tags as string[]) : [];

    return {
      userId: u.id,
      email: u.email,
      displayName: u.displayName,
      role: normalizeUserRole(u.role, u.email),
      packageSlug: u.packageSlug,
      isSuspended: u.isSuspended,
      tags,
      adminNotes: crm?.adminNotes || '',
      leadSource: crm?.leadSource || (u.invitedByCode ? `invite:${u.invitedByCode}` : 'organic'),
      agencyId: crm?.agencyId ?? null,
      agencyName: ag?.name || null,
      daysInactive,
      isAtRisk,
      dailyAiUsed: aiMap.get(u.id) || 0,
      alertsCount: alertMap.get(u.id) || 0,
      watchlistsCount: watchMap.get(u.id) || 0,
      lastActiveAt: u.lastActiveAt.toISOString(),
      createdAt: u.createdAt.toISOString(),
    };
  });

  return {
    funnel: {
      signedUp: members.length,
      activeLast7d: userRows.filter((u) => u.lastActiveAt >= sevenDaysAgo && !u.isSuspended).length,
      freeLimitExplorers: members.filter((m) => m.packageSlug === 'free' && m.dailyAiUsed >= 2).length,
      paidMembers: members.filter((m) => m.packageSlug === 'pro' || m.packageSlug === 'vip').length,
      vipMembers: members.filter((m) => m.packageSlug === 'vip').length,
      atRiskMembers: members.filter((m) => m.isAtRisk).length,
    },
    members,
  };
}

export async function updateMemberCrmRecord(params: {
  userId: number;
  tags?: string[];
  adminNotes?: string;
  leadSource?: string;
  agencyId?: number | null;
  actorUserId?: number;
  actorEmail: string;
}) {
  const [userRow] = await db.select().from(users).where(eq(users.id, params.userId)).limit(1);
  if (!userRow) return null;

  const cleanTags = Array.isArray(params.tags)
    ? Array.from(new Set(params.tags.map((t) => String(t).trim().slice(0, 32)).filter(Boolean))).slice(0, 12)
    : undefined;

  const [existing] = await db
    .select()
    .from(memberCrmMetadata)
    .where(eq(memberCrmMetadata.userId, params.userId))
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(memberCrmMetadata)
      .set({
        tags: cleanTags !== undefined ? cleanTags : existing.tags,
        adminNotes:
          params.adminNotes !== undefined ? params.adminNotes.trim().slice(0, 1000) : existing.adminNotes,
        leadSource:
          params.leadSource !== undefined ? params.leadSource.trim().slice(0, 60) : existing.leadSource,
        agencyId: params.agencyId !== undefined ? params.agencyId : existing.agencyId,
        updatedAt: new Date(),
      })
      .where(eq(memberCrmMetadata.userId, params.userId))
      .returning();

    await recordAdminAuditLog({
      actorUserId: params.actorUserId,
      actorEmail: params.actorEmail,
      action: 'crm_member_updated',
      target: userRow.email,
      details: `tags=${JSON.stringify(updated.tags)}, source=${updated.leadSource}`,
    });
    return updated;
  }

  const [created] = await db
    .insert(memberCrmMetadata)
    .values({
      userId: params.userId,
      tags: cleanTags || [],
      adminNotes: (params.adminNotes || '').trim().slice(0, 1000),
      leadSource: (params.leadSource || 'organic').trim().slice(0, 60),
      agencyId: params.agencyId ?? null,
    })
    .returning();

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'crm_member_updated',
    target: userRow.email,
    details: `tags=${JSON.stringify(created.tags)}, source=${created.leadSource}`,
  });

  return created;
}

// ── 7. Active Sessions, Security Revocation & Role Permissions Matrix ────────

export function deriveSessionKey(uid: string, authTimeSec: number, userAgent: string): string {
  const uaCore = String(userAgent || '').slice(0, 64);
  return crypto
    .createHash('sha256')
    .update(`${uid}:${authTimeSec || 0}:${uaCore}`)
    .digest('hex')
    .slice(0, 48);
}

function summarizeDeviceLabel(ua: string): string {
  const s = ua.toLowerCase();
  const os = s.includes('mac os')
    ? 'macOS'
    : s.includes('windows')
    ? 'Windows'
    : s.includes('android')
    ? 'Android'
    : s.includes('iphone') || s.includes('ipad')
    ? 'iOS'
    : s.includes('linux')
    ? 'Linux'
    : 'Browser';
  const browser = s.includes('edg/')
    ? 'Edge'
    : s.includes('chrome/')
    ? 'Chrome'
    : s.includes('firefox/')
    ? 'Firefox'
    : s.includes('safari/')
    ? 'Safari'
    : 'Client';
  return `${browser} · ${os}`;
}

const SESSION_CACHE_TTL_MS = 15_000;
const sessionCheckCache = new Map<
  string,
  { revoked: boolean; lastTouchMs: number; expiresAt: number }
>();

export async function recordAndCheckUserSession(params: {
  userId: number;
  uid: string;
  authTimeSec: number;
  ipAddress: string;
  userAgent: string;
}): Promise<{ revoked: boolean; sessionKey: string }> {
  const sessionKey = deriveSessionKey(params.uid, params.authTimeSec, params.userAgent);
  const now = Date.now();
  const cached = sessionCheckCache.get(sessionKey);
  if (cached && cached.expiresAt > now) {
    if (cached.revoked) {
      return { revoked: true, sessionKey };
    }
    if (now - cached.lastTouchMs <= 120_000) {
      return { revoked: false, sessionKey };
    }
  }

  const [existing] = await db
    .select()
    .from(userSessions)
    .where(eq(userSessions.sessionKey, sessionKey))
    .limit(1);

  if (existing) {
    if (existing.isRevoked) {
      sessionCheckCache.set(sessionKey, {
        revoked: true,
        lastTouchMs: existing.lastSeenAt.getTime(),
        expiresAt: now + 60_000,
      });
      return { revoked: true, sessionKey };
    }
    let lastTouchMs = existing.lastSeenAt.getTime();
    // Touch at most once per 2 minutes to minimize DB writes
    if (now - lastTouchMs > 120_000) {
      await db
        .update(userSessions)
        .set({ lastSeenAt: new Date(now), ipAddress: params.ipAddress.slice(0, 64) })
        .where(eq(userSessions.id, existing.id));
      lastTouchMs = now;
    }
    sessionCheckCache.set(sessionKey, {
      revoked: false,
      lastTouchMs,
      expiresAt: now + SESSION_CACHE_TTL_MS,
    });
    return { revoked: false, sessionKey };
  }

  await db
    .insert(userSessions)
    .values({
      userId: params.userId,
      sessionKey,
      deviceLabel: summarizeDeviceLabel(params.userAgent),
      ipAddress: params.ipAddress.slice(0, 64),
      userAgent: params.userAgent.slice(0, 220),
      isRevoked: false,
    })
    .onConflictDoNothing({ target: userSessions.sessionKey });

  sessionCheckCache.set(sessionKey, {
    revoked: false,
    lastTouchMs: now,
    expiresAt: now + SESSION_CACHE_TTL_MS,
  });
  return { revoked: false, sessionKey };
}

export async function listUserSessionsForAdmin(): Promise<UserSessionRecordDto[]> {
  const [rows, userRows] = await Promise.all([
    db.select().from(userSessions).orderBy(desc(userSessions.lastSeenAt)).limit(150),
    db.select().from(users),
  ]);
  const userMap = new Map(userRows.map((u) => [u.id, u]));

  return rows.map((r) => {
    const u = userMap.get(r.userId);
    return {
      id: r.id,
      userId: r.userId,
      userEmail: u?.email || `user#${r.userId}`,
      userRole: u ? normalizeUserRole(u.role, u.email) : 'member',
      deviceLabel: r.deviceLabel,
      ipAddress: r.ipAddress || '—',
      userAgent: r.userAgent,
      isRevoked: r.isRevoked,
      lastSeenAt: r.lastSeenAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
    };
  });
}

export async function revokeUserSessionById(
  sessionId: number,
  actor: { userId?: number; email: string }
) {
  const [updated] = await db
    .update(userSessions)
    .set({ isRevoked: true })
    .where(eq(userSessions.id, sessionId))
    .returning();
  if (!updated) return null;

  sessionCheckCache.set(updated.sessionKey, {
    revoked: true,
    lastTouchMs: Date.now(),
    expiresAt: Date.now() + 120_000,
  });

  await recordAdminAuditLog({
    actorUserId: actor.userId,
    actorEmail: actor.email,
    action: 'session_revoked',
    target: `session#${updated.id} (user#${updated.userId})`,
    details: `Forced logout on ${updated.deviceLabel} (${updated.ipAddress || 'unknown IP'})`,
  });

  return updated;
}

export async function listRolePermissionsMatrix(): Promise<RolePermissionMatrixRowDto[]> {
  await ensureManagementSeeded();
  const rows = await db.select().from(rolePermissions).orderBy(rolePermissions.id);
  return rows.map((r) => ({
    role: r.role,
    label: r.label,
    canManageTickets: r.canManageTickets,
    canViewBilling: r.canViewBilling,
    canIssueRefunds: r.canIssueRefunds,
    canManageAgencies: r.canManageAgencies,
    canManageCrm: r.canManageCrm,
    canPublishComms: r.canPublishComms,
    canManageSecurity: r.canManageSecurity,
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function updateRolePermissionsRow(
  role: string,
  patch: Partial<Omit<RolePermissionMatrixRowDto, 'role' | 'label' | 'updatedAt'>>,
  actor: { userId?: number; email: string }
) {
  if (role === 'admin') return null; // Admin always retains full privileges
  const [updated] = await db
    .update(rolePermissions)
    .set({
      ...(patch.canManageTickets !== undefined ? { canManageTickets: Boolean(patch.canManageTickets) } : {}),
      ...(patch.canViewBilling !== undefined ? { canViewBilling: Boolean(patch.canViewBilling) } : {}),
      ...(patch.canIssueRefunds !== undefined ? { canIssueRefunds: Boolean(patch.canIssueRefunds) } : {}),
      ...(patch.canManageAgencies !== undefined ? { canManageAgencies: Boolean(patch.canManageAgencies) } : {}),
      ...(patch.canManageCrm !== undefined ? { canManageCrm: Boolean(patch.canManageCrm) } : {}),
      ...(patch.canPublishComms !== undefined ? { canPublishComms: Boolean(patch.canPublishComms) } : {}),
      ...(patch.canManageSecurity !== undefined ? { canManageSecurity: Boolean(patch.canManageSecurity) } : {}),
      updatedAt: new Date(),
    })
    .where(eq(rolePermissions.role, role))
    .returning();
  if (!updated) return null;

  await recordAdminAuditLog({
    actorUserId: actor.userId,
    actorEmail: actor.email,
    action: 'role_permissions_updated',
    target: role,
    details: JSON.stringify(patch),
  });

  return updated;
}

// ── 8. Feedback & Bug Triage Board ───────────────────────────────────────────

export async function listFeedbackBoard(viewerUserId?: number): Promise<FeedbackItemDto[]> {
  const [items, votes] = await Promise.all([
    db.select().from(feedbackItems).orderBy(desc(feedbackItems.upvotes), desc(feedbackItems.createdAt)).limit(100),
    viewerUserId
      ? db.select().from(feedbackVotes).where(eq(feedbackVotes.userId, viewerUserId))
      : Promise.resolve([]),
  ]);

  const votedSet = new Set(votes.map((v) => v.feedbackId));
  return items.map((i) => ({
    id: i.id,
    userId: i.userId,
    authorEmail: i.authorEmail,
    authorRole: i.authorRole,
    kind: i.kind as 'bug' | 'feature',
    title: i.title,
    description: i.description,
    severity: i.severity as FeedbackItemDto['severity'],
    status: i.status as FeedbackItemDto['status'],
    environmentInfo: i.environmentInfo,
    upvotes: i.upvotes,
    hasVoted: votedSet.has(i.id),
    adminResponse: i.adminResponse,
    createdAt: i.createdAt.toISOString(),
    updatedAt: i.updatedAt.toISOString(),
  }));
}

export async function createFeedbackItemRecord(params: {
  userId: number;
  authorEmail: string;
  authorRole: string;
  kind: 'bug' | 'feature';
  title: string;
  description: string;
  severity: FeedbackItemDto['severity'];
  environmentInfo?: string;
}) {
  const [created] = await db
    .insert(feedbackItems)
    .values({
      userId: params.userId,
      authorEmail: params.authorEmail,
      authorRole: params.authorRole,
      kind: params.kind,
      title: params.title.trim().slice(0, 140),
      description: params.description.trim().slice(0, 1500),
      severity: params.severity,
      status: 'reported',
      environmentInfo: (params.environmentInfo || '').trim().slice(0, 240),
      upvotes: 1,
    })
    .returning();

  await db
    .insert(feedbackVotes)
    .values({ feedbackId: created.id, userId: params.userId })
    .onConflictDoNothing();

  return created;
}

export async function toggleFeedbackUpvote(feedbackId: number, userId: number) {
  const [existing] = await db
    .select()
    .from(feedbackVotes)
    .where(and(eq(feedbackVotes.feedbackId, feedbackId), eq(feedbackVotes.userId, userId)))
    .limit(1);

  if (existing) {
    await db.delete(feedbackVotes).where(eq(feedbackVotes.id, existing.id));
    await db
      .update(feedbackItems)
      .set({ upvotes: sql`GREATEST(0, ${feedbackItems.upvotes} - 1)` })
      .where(eq(feedbackItems.id, feedbackId));
    return { voted: false };
  }

  await db.insert(feedbackVotes).values({ feedbackId, userId }).onConflictDoNothing();
  await db
    .update(feedbackItems)
    .set({ upvotes: sql`${feedbackItems.upvotes} + 1` })
    .where(eq(feedbackItems.id, feedbackId));
  return { voted: true };
}

export async function updateFeedbackAdminStatus(params: {
  feedbackId: number;
  status: FeedbackItemDto['status'];
  adminResponse?: string;
  actorUserId?: number;
  actorEmail: string;
}) {
  const [updated] = await db
    .update(feedbackItems)
    .set({
      status: params.status,
      ...(params.adminResponse !== undefined
        ? { adminResponse: params.adminResponse.trim().slice(0, 500) }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(feedbackItems.id, params.feedbackId))
    .returning();
  if (!updated) return null;

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'feedback_triaged',
    target: updated.title,
    details: `status=${updated.status}`,
  });

  return updated;
}

// ── 9. CMS Legal, FAQ & Brand Documents ──────────────────────────────────────

export async function listCmsDocuments(): Promise<CmsDocumentDto[]> {
  await ensureManagementSeeded();
  const rows = await db.select().from(cmsDocuments).orderBy(cmsDocuments.id);
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug as CmsDocumentDto['slug'],
    title: r.title,
    content: r.content,
    version: r.version,
    requireReaccept: r.requireReaccept,
    updatedByEmail: r.updatedByEmail,
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function updateCmsDocumentRecord(params: {
  slug: CmsDocumentDto['slug'];
  title: string;
  content: string;
  version: string;
  requireReaccept: boolean;
  actorUserId?: number;
  actorEmail: string;
}) {
  await ensureManagementSeeded();
  const [updated] = await db
    .update(cmsDocuments)
    .set({
      title: params.title.trim().slice(0, 120),
      content: params.content.trim().slice(0, 15000),
      version: params.version.trim().slice(0, 24),
      requireReaccept: Boolean(params.requireReaccept),
      updatedByEmail: params.actorEmail,
      updatedAt: new Date(),
    })
    .where(eq(cmsDocuments.slug, params.slug))
    .returning();
  if (!updated) return null;

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'cms_document_updated',
    target: updated.slug,
    details: `version=${updated.version}, reaccept=${updated.requireReaccept}`,
  });

  return updated;
}
