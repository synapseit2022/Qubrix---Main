import { asc, eq, inArray } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  rbacEmployeeAccess,
  supportDepartments,
  supportRoutingRules,
  supportTickets,
  users,
} from '../../src/db/schema.ts';
import type {
  SupportAssignableStaffDto,
  SupportDepartmentDto,
  SupportRoutingRuleDto,
  TicketCategory,
  TicketPriority,
} from '../../src/types/management.ts';
import { normalizeUserRole, recordAdminAuditLog } from './accessControlService.ts';

let deptSeedPromise: Promise<void> | null = null;

const DEFAULT_DEPARTMENTS: Array<{
  slug: string;
  name: string;
  description: string;
  autoAssignStrategy: 'least_loaded' | 'lead_first' | 'round_robin' | 'manual';
  slaMinutes: number;
  sortOrder: number;
}> = [
  {
    slug: 'general_support',
    name: 'General Support',
    description: 'Member inquiries, onboarding help, and terminal guidance.',
    autoAssignStrategy: 'least_loaded',
    slaMinutes: 120,
    sortOrder: 1,
  },
  {
    slug: 'billing_finance',
    name: 'Billing & Payments',
    description: 'Invoices, crypto checkout verification, refunds, and subscription upgrades.',
    autoAssignStrategy: 'least_loaded',
    slaMinutes: 90,
    sortOrder: 2,
  },
  {
    slug: 'university_partnerships',
    name: 'University & Club Partnerships',
    description: 'Campus clubs, partnership agreements, merch kits, and sponsorship grants.',
    autoAssignStrategy: 'lead_first',
    slaMinutes: 240,
    sortOrder: 3,
  },
  {
    slug: 'technical_quant',
    name: 'Technical & Quant Desk',
    description: 'WebSocket data, chart streams, platform reliability, and bug triage.',
    autoAssignStrategy: 'least_loaded',
    slaMinutes: 90,
    sortOrder: 4,
  },
  {
    slug: 'compliance_security',
    name: 'Security & Compliance',
    description: 'Account locks, suspicious activity, legal/privacy, and access disputes.',
    autoAssignStrategy: 'lead_first',
    slaMinutes: 60,
    sortOrder: 5,
  },
];

const DEFAULT_ROUTING_RULES: Array<{
  name: string;
  departmentSlug: string;
  matchCategory: string;
  matchKeywords: string[];
  priorityOverride: string;
  sortOrder: number;
}> = [
  {
    name: 'Billing & Refund Inquiries',
    departmentSlug: 'billing_finance',
    matchCategory: 'billing',
    matchKeywords: ['invoice', 'refund', 'payment', 'checkout', 'charge', 'usdt', 'stripe', 'upgrade'],
    priorityOverride: 'high',
    sortOrder: 1,
  },
  {
    name: 'University & Club Partnerships',
    departmentSlug: 'university_partnerships',
    matchCategory: 'university_partnership',
    matchKeywords: ['university', 'campus', 'club', 'mou', 'sponsorship', 'merch', 'ambassador', 'certificate'],
    priorityOverride: '',
    sortOrder: 2,
  },
  {
    name: 'Security & Compliance Escalations',
    departmentSlug: 'compliance_security',
    matchCategory: 'compliance_security',
    matchKeywords: ['hacked', 'breach', 'security', 'lock', 'gdpr', 'privacy', 'suspend', 'unauthorized'],
    priorityOverride: 'urgent',
    sortOrder: 3,
  },
  {
    name: 'Bugs & Technical Engineering',
    departmentSlug: 'technical_quant',
    matchCategory: 'bug',
    matchKeywords: ['bug', 'error', 'webhook', 'bot', 'api', 'chart', 'websocket', 'crash'],
    priorityOverride: '',
    sortOrder: 4,
  },
];

export async function ensureSupportDepartmentsSeeded(): Promise<void> {
  if (deptSeedPromise) return deptSeedPromise;
  deptSeedPromise = (async () => {
    try {
      for (const d of DEFAULT_DEPARTMENTS) {
        await db
          .insert(supportDepartments)
          .values({ ...d, isActive: true })
          .onConflictDoNothing({ target: supportDepartments.slug });
      }
      const existingRules = await db
        .select({ id: supportRoutingRules.id })
        .from(supportRoutingRules)
        .limit(1);
      if (existingRules.length === 0) {
        await db.insert(supportRoutingRules).values(
          DEFAULT_ROUTING_RULES.map((r) => ({
            name: r.name,
            departmentSlug: r.departmentSlug,
            matchCategory: r.matchCategory,
            matchKeywordsJson: r.matchKeywords,
            priorityOverride: r.priorityOverride,
            sortOrder: r.sortOrder,
            isActive: true,
          }))
        );
      }
    } catch (err) {
      deptSeedPromise = null;
      throw err;
    }
  })();
  return deptSeedPromise;
}

export function evaluateRoutingMatch(input: {
  requestedDepartmentSlug?: string;
  category: TicketCategory | string;
  subject: string;
  message: string;
  priority: TicketPriority;
  departments: Array<{ slug: string; name: string; isActive: boolean }>;
  rules: Array<{
    name: string;
    departmentSlug: string;
    matchCategory: string;
    matchKeywords: string[];
    priorityOverride: string;
    autoAssignUserId: number | null;
    isActive: boolean;
  }>;
}): {
  departmentSlug: string;
  departmentName: string;
  matchedRuleName: string;
  priority: TicketPriority;
  preferredAssigneeUserId: number | null;
  routingMode: 'auto' | 'manual';
} {
  const activeDepts = input.departments.filter((d) => d.isActive);
  const deptBySlug = new Map(activeDepts.map((d) => [d.slug, d]));

  if (input.requestedDepartmentSlug && deptBySlug.has(input.requestedDepartmentSlug)) {
    const chosen = deptBySlug.get(input.requestedDepartmentSlug)!;
    return {
      departmentSlug: chosen.slug,
      departmentName: chosen.name,
      matchedRuleName: 'Direct Department Selection',
      priority: input.priority,
      preferredAssigneeUserId: null,
      routingMode: 'manual',
    };
  }

  const haystack = `${input.subject} ${input.message}`.toLowerCase();
  for (const rule of input.rules) {
    if (!rule.isActive) continue;
    const dept = deptBySlug.get(rule.departmentSlug);
    if (!dept) continue;

    const categoryMatched =
      rule.matchCategory && rule.matchCategory.toLowerCase() === String(input.category).toLowerCase();
    const keywordMatched = (rule.matchKeywords || []).some(
      (kw) => kw.trim().length > 1 && haystack.includes(kw.trim().toLowerCase())
    );

    if (categoryMatched || keywordMatched) {
      const validPrio: TicketPriority[] = ['low', 'normal', 'high', 'urgent'];
      const nextPriority = validPrio.includes(rule.priorityOverride as TicketPriority)
        ? (rule.priorityOverride as TicketPriority)
        : input.priority;
      return {
        departmentSlug: dept.slug,
        departmentName: dept.name,
        matchedRuleName: rule.name,
        priority: nextPriority,
        preferredAssigneeUserId: rule.autoAssignUserId ?? null,
        routingMode: 'auto',
      };
    }
  }

  const fallback =
    deptBySlug.get('general_support') || activeDepts[0] || {
      slug: 'general_support',
      name: 'General Support',
    };
  return {
    departmentSlug: fallback.slug,
    departmentName: fallback.name,
    matchedRuleName: 'Default General Queue',
    priority: input.priority,
    preferredAssigneeUserId: null,
    routingMode: 'auto',
  };
}

export async function listDepartmentsAndRouting(): Promise<{
  departments: SupportDepartmentDto[];
  rules: SupportRoutingRuleDto[];
  staff: SupportAssignableStaffDto[];
}> {
  await ensureSupportDepartmentsSeeded();

  const [deptRows, ruleRows, userRows, accessRows, openTicketRows] = await Promise.all([
    db.select().from(supportDepartments).orderBy(asc(supportDepartments.sortOrder)),
    db.select().from(supportRoutingRules).orderBy(asc(supportRoutingRules.sortOrder)),
    db.select().from(users).orderBy(users.email),
    db.select().from(rbacEmployeeAccess),
    db
      .select({
        id: supportTickets.id,
        departmentSlug: supportTickets.departmentSlug,
        assignedAgentUserId: supportTickets.assignedAgentUserId,
        status: supportTickets.status,
      })
      .from(supportTickets)
      .where(inArray(supportTickets.status, ['open', 'in_progress', 'waiting_user'])),
  ]);

  const deptBySlug = new Map(deptRows.map((d) => [d.slug, d]));
  const userById = new Map(userRows.map((u) => [u.id, u]));
  const accessByUser = new Map(accessRows.map((a) => [a.userId, a]));

  const workloadByUser = new Map<number, number>();
  const openCountByDept = new Map<string, number>();
  for (const t of openTicketRows) {
    openCountByDept.set(t.departmentSlug, (openCountByDept.get(t.departmentSlug) || 0) + 1);
    if (t.assignedAgentUserId) {
      workloadByUser.set(t.assignedAgentUserId, (workloadByUser.get(t.assignedAgentUserId) || 0) + 1);
    }
  }

  const staff: SupportAssignableStaffDto[] = [];
  const employeeCountByDept = new Map<string, number>();

  for (const u of userRows) {
    const normRole = normalizeUserRole(u.role, u.email);
    const acc = accessByUser.get(u.id);
    const isStaffMember = normRole === 'admin' || normRole === 'support' || Boolean(acc);
    if (!isStaffMember || u.isSuspended || (acc && !acc.isEmployeeActive)) continue;

    const deptSlug = acc?.departmentSlug || (normRole === 'admin' ? 'executive' : 'general_support');
    const deptName =
      deptBySlug.get(deptSlug)?.name || acc?.departmentName || 'General Support';

    employeeCountByDept.set(deptSlug, (employeeCountByDept.get(deptSlug) || 0) + 1);

    staff.push({
      userId: u.id,
      email: u.email,
      displayName: u.displayName,
      role: normRole,
      departmentSlug: deptSlug,
      departmentName: deptName,
      canReceiveRoutedTickets: acc ? acc.canReceiveRoutedTickets : true,
      activeWorkloadCount: workloadByUser.get(u.id) || 0,
      maxConcurrentTickets: acc?.maxConcurrentTickets ?? 15,
    });
  }

  const departments: SupportDepartmentDto[] = deptRows.map((d) => ({
    id: d.id,
    slug: d.slug,
    name: d.name,
    description: d.description,
    leadUserId: d.leadUserId,
    leadEmail: d.leadEmail || (d.leadUserId ? userById.get(d.leadUserId)?.email || '' : ''),
    autoAssignStrategy: d.autoAssignStrategy as SupportDepartmentDto['autoAssignStrategy'],
    slaMinutes: d.slaMinutes,
    isActive: d.isActive,
    sortOrder: d.sortOrder,
    activeEmployeeCount: employeeCountByDept.get(d.slug) || 0,
    openTicketsCount: openCountByDept.get(d.slug) || 0,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  }));

  const rules: SupportRoutingRuleDto[] = ruleRows.map((r) => ({
    id: r.id,
    name: r.name,
    departmentSlug: r.departmentSlug,
    departmentName: deptBySlug.get(r.departmentSlug)?.name || r.departmentSlug,
    matchCategory: r.matchCategory,
    matchKeywords: Array.isArray(r.matchKeywordsJson) ? r.matchKeywordsJson : [],
    priorityOverride: r.priorityOverride,
    autoAssignUserId: r.autoAssignUserId,
    autoAssignUserEmail: r.autoAssignUserId ? userById.get(r.autoAssignUserId)?.email || '' : '',
    sortOrder: r.sortOrder,
    isActive: r.isActive,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));

  return { departments, rules, staff };
}

export async function resolveDepartmentAndAssigneeForTicket(params: {
  requestedDepartmentSlug?: string;
  category: TicketCategory;
  priority: TicketPriority;
  subject: string;
  message: string;
}): Promise<{
  departmentSlug: string;
  departmentName: string;
  routedByRule: string;
  routingMode: 'auto' | 'manual';
  priority: TicketPriority;
  assignedAgentUserId: number | null;
  assignedAgentEmail: string;
}> {
  const { departments, rules, staff } = await listDepartmentsAndRouting();
  const match = evaluateRoutingMatch({
    requestedDepartmentSlug: params.requestedDepartmentSlug,
    category: params.category,
    subject: params.subject,
    message: params.message,
    priority: params.priority,
    departments,
    rules,
  });

  const dept = departments.find((d) => d.slug === match.departmentSlug);
  const eligible = staff.filter(
    (s) => s.canReceiveRoutedTickets && s.activeWorkloadCount < s.maxConcurrentTickets
  );
  const deptCandidates = eligible.filter((s) => s.departmentSlug === match.departmentSlug);
  const pool = deptCandidates.length > 0 ? deptCandidates : eligible;

  let chosen: SupportAssignableStaffDto | undefined;
  if (match.preferredAssigneeUserId) {
    chosen = eligible.find((s) => s.userId === match.preferredAssigneeUserId);
  }
  if (!chosen && dept?.autoAssignStrategy !== 'manual' && pool.length > 0) {
    if (dept?.autoAssignStrategy === 'lead_first' && dept.leadUserId) {
      chosen = pool.find((s) => s.userId === dept.leadUserId);
    }
    if (!chosen) {
      chosen = [...pool].sort((a, b) => a.activeWorkloadCount - b.activeWorkloadCount)[0];
    }
  }

  return {
    departmentSlug: match.departmentSlug,
    departmentName: match.departmentName,
    routedByRule: match.matchedRuleName,
    routingMode: match.routingMode,
    priority: match.priority,
    assignedAgentUserId: chosen?.userId ?? null,
    assignedAgentEmail: chosen?.email ?? '',
  };
}

export async function upsertSupportDepartment(params: {
  id?: number;
  slug: string;
  name: string;
  description?: string;
  leadUserId?: number | null;
  autoAssignStrategy?: 'least_loaded' | 'lead_first' | 'round_robin' | 'manual';
  slaMinutes?: number;
  isActive?: boolean;
  sortOrder?: number;
  actorEmail: string;
}) {
  await ensureSupportDepartmentsSeeded();
  const slug = params.slug.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
  if (!slug || !params.name.trim()) throw new Error('Department slug and name are required.');

  let leadEmail = '';
  if (params.leadUserId) {
    const [lead] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, Number(params.leadUserId)))
      .limit(1);
    leadEmail = lead?.email || '';
  }

  const payload = {
    slug,
    name: params.name.trim(),
    description: (params.description || '').trim(),
    leadUserId: params.leadUserId ?? null,
    leadEmail,
    autoAssignStrategy: params.autoAssignStrategy || 'least_loaded',
    slaMinutes: Math.max(5, Math.min(4320, Number(params.slaMinutes || 120))),
    isActive: params.isActive !== false,
    sortOrder: Number(params.sortOrder ?? 20),
    updatedAt: new Date(),
  };

  if (params.id) {
    const [updated] = await db
      .update(supportDepartments)
      .set(payload)
      .where(eq(supportDepartments.id, params.id))
      .returning();
    return updated;
  }
  const [created] = await db.insert(supportDepartments).values(payload).returning();
  await recordAdminAuditLog({
    actorEmail: params.actorEmail,
    action: 'support_department_saved',
    target: created.slug,
    details: `Saved support department ${created.name}`,
  });
  return created;
}

export async function upsertSupportRoutingRule(params: {
  id?: number;
  name: string;
  departmentSlug: string;
  matchCategory?: string;
  matchKeywords: string[];
  priorityOverride?: string;
  autoAssignUserId?: number | null;
  sortOrder?: number;
  isActive?: boolean;
}) {
  await ensureSupportDepartmentsSeeded();
  if (!params.name.trim() || !params.departmentSlug.trim()) {
    throw new Error('Rule name and target department are required.');
  }
  const payload = {
    name: params.name.trim(),
    departmentSlug: params.departmentSlug.trim(),
    matchCategory: (params.matchCategory || '').trim(),
    matchKeywordsJson: (params.matchKeywords || []).map((k) => k.trim()).filter(Boolean),
    priorityOverride: (params.priorityOverride || '').trim(),
    autoAssignUserId: params.autoAssignUserId ?? null,
    sortOrder: Number(params.sortOrder ?? 10),
    isActive: params.isActive !== false,
    updatedAt: new Date(),
  };

  if (params.id) {
    const [updated] = await db
      .update(supportRoutingRules)
      .set(payload)
      .where(eq(supportRoutingRules.id, params.id))
      .returning();
    return updated;
  }
  const [created] = await db.insert(supportRoutingRules).values(payload).returning();
  return created;
}

export async function deleteSupportRoutingRule(id: number) {
  await db.delete(supportRoutingRules).where(eq(supportRoutingRules.id, id));
}
