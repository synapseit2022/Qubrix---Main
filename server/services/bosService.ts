import { desc, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { bosDepartments, bosKpis, bosOkrs, bosSops, bosTasks } from '../../src/db/schema.ts';
import {
  BosDepartmentDto,
  BosKpiDto,
  BosKpiTrend,
  BosOkrDto,
  BosOkrStatus,
  BosOverviewDto,
  BosSopDto,
  BosSopStatus,
  BosTaskDto,
  BosTaskPriority,
  BosTaskStatus,
  computeOkrProgressPct,
} from '../../src/types/operations.ts';

function serializeDept(r: typeof bosDepartments.$inferSelect): BosDepartmentDto {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    leadName: r.leadName,
    leadEmail: r.leadEmail,
    budgetUsd: r.budgetUsd,
    headcountTarget: r.headcountTarget,
    description: r.description,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function serializeOkr(r: typeof bosOkrs.$inferSelect): BosOkrDto {
  return {
    id: r.id,
    objective: r.objective,
    keyResult: r.keyResult,
    department: r.department,
    ownerEmail: r.ownerEmail,
    quarter: r.quarter,
    targetValue: r.targetValue,
    currentValue: r.currentValue,
    unit: r.unit,
    progressPct: r.progressPct,
    status: r.status as BosOkrStatus,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function serializeTask(r: typeof bosTasks.$inferSelect): BosTaskDto {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    department: r.department,
    assigneeEmail: r.assigneeEmail,
    priority: r.priority as BosTaskPriority,
    status: r.status as BosTaskStatus,
    dueDate: r.dueDate,
    okrId: r.okrId ?? null,
    createdByEmail: r.createdByEmail,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function serializeSop(r: typeof bosSops.$inferSelect): BosSopDto {
  return {
    id: r.id,
    title: r.title,
    department: r.department,
    category: r.category,
    version: r.version,
    ownerEmail: r.ownerEmail,
    status: r.status as BosSopStatus,
    content: r.content,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function serializeKpi(r: typeof bosKpis.$inferSelect): BosKpiDto {
  return {
    id: r.id,
    name: r.name,
    department: r.department,
    metricValue: r.metricValue,
    targetValue: r.targetValue,
    unit: r.unit,
    periodLabel: r.periodLabel,
    trend: r.trend as BosKpiTrend,
    ownerEmail: r.ownerEmail,
    notes: r.notes,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export async function ensureBosSeeded(adminEmail = 'sashadab06@gmail.com'): Promise<void> {
  const existingDepts = await db.select().from(bosDepartments).limit(1);
  if (existingDepts.length === 0) {
    await db
      .insert(bosDepartments)
      .values([
        {
          code: 'EXEC',
          name: 'Executive & Operations',
          leadName: 'Platform Owner',
          leadEmail: adminEmail,
          budgetUsd: 25000,
          headcountTarget: 3,
          description: 'Company strategy, governance, financial oversight, and partner agreements.',
        },
        {
          code: 'SUPP',
          name: 'Support & Member Success',
          leadName: 'Support Lead',
          leadEmail: adminEmail,
          budgetUsd: 12000,
          headcountTarget: 5,
          description: 'Ticket triage, billing verification, onboarding, and SLA compliance.',
        },
        {
          code: 'ENG',
          name: 'Platform & Quant Engineering',
          leadName: 'Systems Architect',
          leadEmail: adminEmail,
          budgetUsd: 35000,
          headcountTarget: 6,
          description: 'Core infrastructure, real-time data pipelines, security, and uptime.',
        },
        {
          code: 'GROWTH',
          name: 'Growth & Agency Partners',
          leadName: 'Growth Lead',
          leadEmail: adminEmail,
          budgetUsd: 18000,
          headcountTarget: 4,
          description: 'Marketing agencies, retention CRM, member lifecycle, and product launches.',
        },
      ])
      .onConflictDoNothing();
  }

  const existingOkrs = await db.select().from(bosOkrs).limit(1);
  if (existingOkrs.length === 0) {
    await db.insert(bosOkrs).values([
      {
        objective: 'Scale recurring paid membership retention and onboarding speed',
        keyResult: 'Achieve 94% support SLA compliance within 2 hours',
        department: 'Support & Member Success',
        ownerEmail: adminEmail,
        quarter: 'Q2 2026',
        targetValue: 94,
        currentValue: 88,
        unit: '%',
        progressPct: computeOkrProgressPct(88, 94),
        status: 'on_track',
      },
      {
        objective: 'Expand agency partner acquisition channel',
        keyResult: 'Onboard 15 active rev-share marketing agencies',
        department: 'Growth & Agency Partners',
        ownerEmail: adminEmail,
        quarter: 'Q2 2026',
        targetValue: 15,
        currentValue: 9,
        unit: 'agencies',
        progressPct: computeOkrProgressPct(9, 15),
        status: 'on_track',
      },
    ]);
  }

  const existingSops = await db.select().from(bosSops).limit(1);
  if (existingSops.length === 0) {
    await db.insert(bosSops).values([
      {
        title: 'Support Escalation & Billing Verification SOP',
        department: 'Support & Member Success',
        category: 'Customer Ops',
        version: '1.2',
        ownerEmail: adminEmail,
        status: 'published',
        content:
          '1. Acknowledge every high or urgent ticket within 30 minutes.\n2. Verify member transaction hash or Stripe invoice reference in Billing & Invoices before granting manual upgrades.\n3. Log internal resolution notes and update ticket status to resolved once verified with the member.',
      },
      {
        title: 'Production Deployment & Cloud SQL Parity Checklist',
        department: 'Platform & Quant Engineering',
        category: 'Engineering',
        version: '2.0',
        ownerEmail: adminEmail,
        status: 'published',
        content:
          '1. Run npm test and TypeScript check before deploying.\n2. Verify schema parity across development and production Cloud SQL instances.\n3. Confirm /api/health returns database ok before announcing release.',
      },
    ]);
  }

  const existingKpis = await db.select().from(bosKpis).limit(1);
  if (existingKpis.length === 0) {
    await db.insert(bosKpis).values([
      {
        name: 'Support First-Response SLA (< 2h)',
        department: 'Support & Member Success',
        metricValue: 91,
        targetValue: 95,
        unit: '%',
        periodLabel: 'Monthly',
        trend: 'up',
        ownerEmail: adminEmail,
        notes: 'Tracked live from Support Ticket Queue timestamps.',
      },
      {
        name: 'Member Questionnaire Completion Rate',
        department: 'Growth & Agency Partners',
        metricValue: 74,
        targetValue: 80,
        unit: '%',
        periodLabel: 'Monthly',
        trend: 'up',
        ownerEmail: adminEmail,
        notes: 'Measures onboarding profile completion.',
      },
    ]);
  }
}

export async function getBosOverview(adminEmail?: string): Promise<BosOverviewDto> {
  await ensureBosSeeded(adminEmail).catch(() => {});
  const [depts, okrs, tasks, sops, kpis] = await Promise.all([
    db.select().from(bosDepartments).orderBy(bosDepartments.name),
    db.select().from(bosOkrs).orderBy(desc(bosOkrs.updatedAt)),
    db.select().from(bosTasks).orderBy(desc(bosTasks.updatedAt)),
    db.select().from(bosSops).orderBy(desc(bosSops.updatedAt)),
    db.select().from(bosKpis).orderBy(desc(bosKpis.updatedAt)),
  ]);
  return {
    departments: depts.map(serializeDept),
    okrs: okrs.map(serializeOkr),
    tasks: tasks.map(serializeTask),
    sops: sops.map(serializeSop),
    kpis: kpis.map(serializeKpi),
  };
}

export async function createBosDepartment(input: {
  code: string;
  name: string;
  leadName?: string;
  leadEmail?: string;
  budgetUsd?: number;
  headcountTarget?: number;
  description?: string;
}): Promise<BosDepartmentDto> {
  const [row] = await db
    .insert(bosDepartments)
    .values({
      code: input.code.trim().toUpperCase(),
      name: input.name.trim(),
      leadName: (input.leadName || '').trim(),
      leadEmail: (input.leadEmail || '').trim(),
      budgetUsd: Number(input.budgetUsd || 0),
      headcountTarget: Math.max(1, Number(input.headcountTarget || 1)),
      description: (input.description || '').trim(),
    })
    .returning();
  return serializeDept(row);
}

export async function createBosOkr(input: {
  objective: string;
  keyResult: string;
  department?: string;
  ownerEmail?: string;
  quarter?: string;
  targetValue?: number;
  currentValue?: number;
  unit?: string;
  status?: BosOkrStatus;
}): Promise<BosOkrDto> {
  const target = Number(input.targetValue || 100);
  const current = Number(input.currentValue || 0);
  const progressPct = computeOkrProgressPct(current, target);
  const status = input.status || (progressPct >= 100 ? 'completed' : 'on_track');
  const [row] = await db
    .insert(bosOkrs)
    .values({
      objective: input.objective.trim(),
      keyResult: input.keyResult.trim(),
      department: (input.department || 'Operations').trim(),
      ownerEmail: (input.ownerEmail || '').trim(),
      quarter: (input.quarter || 'Q2 2026').trim(),
      targetValue: target,
      currentValue: current,
      unit: (input.unit || '%').trim(),
      progressPct,
      status,
    })
    .returning();
  return serializeOkr(row);
}

export async function updateBosOkr(
  id: number,
  input: {
    currentValue?: number;
    targetValue?: number;
    status?: BosOkrStatus;
    objective?: string;
    keyResult?: string;
  }
): Promise<BosOkrDto | null> {
  const [existing] = await db.select().from(bosOkrs).where(eq(bosOkrs.id, id)).limit(1);
  if (!existing) return null;
  const targetValue =
    input.targetValue !== undefined ? Number(input.targetValue) : existing.targetValue;
  const currentValue =
    input.currentValue !== undefined ? Number(input.currentValue) : existing.currentValue;
  const progressPct = computeOkrProgressPct(currentValue, targetValue);
  const status = input.status || (progressPct >= 100 ? 'completed' : existing.status);
  const [updated] = await db
    .update(bosOkrs)
    .set({
      objective: input.objective?.trim() || existing.objective,
      keyResult: input.keyResult?.trim() || existing.keyResult,
      targetValue,
      currentValue,
      progressPct,
      status,
      updatedAt: new Date(),
    })
    .where(eq(bosOkrs.id, id))
    .returning();
  return serializeOkr(updated);
}

export async function deleteBosOkr(id: number): Promise<void> {
  await db.delete(bosOkrs).where(eq(bosOkrs.id, id));
}

export async function createBosTask(input: {
  title: string;
  description?: string;
  department?: string;
  assigneeEmail?: string;
  priority?: BosTaskPriority;
  status?: BosTaskStatus;
  dueDate?: string;
  okrId?: number | null;
  createdByEmail: string;
}): Promise<BosTaskDto> {
  const [row] = await db
    .insert(bosTasks)
    .values({
      title: input.title.trim(),
      description: (input.description || '').trim(),
      department: (input.department || 'Operations').trim(),
      assigneeEmail: (input.assigneeEmail || '').trim(),
      priority: input.priority || 'medium',
      status: input.status || 'backlog',
      dueDate: (input.dueDate || '').trim(),
      okrId: input.okrId ?? null,
      createdByEmail: input.createdByEmail,
    })
    .returning();
  return serializeTask(row);
}

export async function updateBosTask(
  id: number,
  input: {
    status?: BosTaskStatus;
    priority?: BosTaskPriority;
    assigneeEmail?: string;
    title?: string;
    description?: string;
    dueDate?: string;
  }
): Promise<BosTaskDto | null> {
  const [existing] = await db.select().from(bosTasks).where(eq(bosTasks.id, id)).limit(1);
  if (!existing) return null;
  const [updated] = await db
    .update(bosTasks)
    .set({
      status: input.status ?? existing.status,
      priority: input.priority ?? existing.priority,
      assigneeEmail:
        input.assigneeEmail !== undefined ? input.assigneeEmail.trim() : existing.assigneeEmail,
      title: input.title !== undefined ? input.title.trim() : existing.title,
      description:
        input.description !== undefined ? input.description.trim() : existing.description,
      dueDate: input.dueDate !== undefined ? input.dueDate.trim() : existing.dueDate,
      updatedAt: new Date(),
    })
    .where(eq(bosTasks.id, id))
    .returning();
  return serializeTask(updated);
}

export async function deleteBosTask(id: number): Promise<void> {
  await db.delete(bosTasks).where(eq(bosTasks.id, id));
}

export async function createBosSop(input: {
  title: string;
  department?: string;
  category?: string;
  version?: string;
  ownerEmail: string;
  status?: BosSopStatus;
  content: string;
}): Promise<BosSopDto> {
  const [row] = await db
    .insert(bosSops)
    .values({
      title: input.title.trim(),
      department: (input.department || 'Operations').trim(),
      category: (input.category || 'Runbook').trim(),
      version: (input.version || '1.0').trim(),
      ownerEmail: input.ownerEmail,
      status: input.status || 'published',
      content: input.content.trim(),
    })
    .returning();
  return serializeSop(row);
}

export async function updateBosSop(
  id: number,
  input: {
    title?: string;
    department?: string;
    category?: string;
    version?: string;
    status?: BosSopStatus;
    content?: string;
  }
): Promise<BosSopDto | null> {
  const [existing] = await db.select().from(bosSops).where(eq(bosSops.id, id)).limit(1);
  if (!existing) return null;
  const [updated] = await db
    .update(bosSops)
    .set({
      title: input.title?.trim() || existing.title,
      department: input.department?.trim() || existing.department,
      category: input.category?.trim() || existing.category,
      version: input.version?.trim() || existing.version,
      status: input.status ?? existing.status,
      content: input.content?.trim() || existing.content,
      updatedAt: new Date(),
    })
    .where(eq(bosSops.id, id))
    .returning();
  return serializeSop(updated);
}

export async function deleteBosSop(id: number): Promise<void> {
  await db.delete(bosSops).where(eq(bosSops.id, id));
}

export async function createBosKpi(input: {
  name: string;
  department?: string;
  metricValue: number;
  targetValue: number;
  unit?: string;
  periodLabel?: string;
  trend?: BosKpiTrend;
  ownerEmail?: string;
  notes?: string;
}): Promise<BosKpiDto> {
  const [row] = await db
    .insert(bosKpis)
    .values({
      name: input.name.trim(),
      department: (input.department || 'Executive').trim(),
      metricValue: Number(input.metricValue || 0),
      targetValue: Number(input.targetValue || 0),
      unit: (input.unit || '').trim(),
      periodLabel: (input.periodLabel || 'Monthly').trim(),
      trend: input.trend || 'up',
      ownerEmail: (input.ownerEmail || '').trim(),
      notes: (input.notes || '').trim(),
    })
    .returning();
  return serializeKpi(row);
}

export async function updateBosKpi(
  id: number,
  input: {
    metricValue?: number;
    targetValue?: number;
    trend?: BosKpiTrend;
    notes?: string;
  }
): Promise<BosKpiDto | null> {
  const [existing] = await db.select().from(bosKpis).where(eq(bosKpis.id, id)).limit(1);
  if (!existing) return null;
  const [updated] = await db
    .update(bosKpis)
    .set({
      metricValue:
        input.metricValue !== undefined ? Number(input.metricValue) : existing.metricValue,
      targetValue:
        input.targetValue !== undefined ? Number(input.targetValue) : existing.targetValue,
      trend: input.trend ?? existing.trend,
      notes: input.notes !== undefined ? input.notes.trim() : existing.notes,
      updatedAt: new Date(),
    })
    .where(eq(bosKpis.id, id))
    .returning();
  return serializeKpi(updated);
}

export async function deleteBosKpi(id: number): Promise<void> {
  await db.delete(bosKpis).where(eq(bosKpis.id, id));
}
