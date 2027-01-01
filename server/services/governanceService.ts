import crypto from 'node:crypto';
import { desc, eq, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  adminAuditLogs,
  featureControls,
  governanceApprovalRequests,
  hrEmployees,
  rbacDepartments,
  rbacEmployeeAccess,
  rbacRoles,
  rbacUserRoles,
  telegramAutomationSettings,
  users,
} from '../../src/db/schema.ts';
import { isBootstrapAdminEmail } from '../../src/db/users.ts';
import { FEATURE_KEYS, type FeatureKey, type GlobalFeatureMode } from '../../src/types/access.ts';
import type {
  ApprovalCategory,
  ApprovalDecisionEntry,
  ApprovalStatus,
  DepartmentColor,
  GovernanceApprovalRequestDto,
  GovernanceControlsDto,
  GovernanceOverviewDto,
  HierarchyStaffNodeDto,
  RbacDepartmentDto,
} from '../../src/types/governance.ts';
import { normalizeRoleSlug } from '../../src/types/rbac.ts';
import {
  applyBulkGlobalFeatureMode,
  getPlatformSettings,
  recordAdminAuditLog,
  updateGlobalFeatureMode,
  updatePlatformSettings,
  type DbUserRow,
} from './accessControlService.ts';
import {
  createRbacRole,
  getRbacSessionForUser,
  updateEmployeeAccessAndRoles,
  updateRbacRole,
} from './rbacService.ts';

let deptSeedPromise: Promise<void> | null = null;

const VALID_COLORS: DepartmentColor[] = ['sky', 'emerald', 'indigo', 'amber', 'rose', 'slate'];

const DEFAULT_DEPARTMENTS: Array<{
  slug: string;
  name: string;
  code: string;
  description: string;
  parentSlug: string | null;
  color: DepartmentColor;
  minApprovalLevel: number;
  requiresSeniorApproval: boolean;
  sortOrder: number;
}> = [
  {
    slug: 'executive',
    name: 'Executive & Admin',
    code: 'EXEC',
    description: 'Platform ownership, emergency kill-switch governance, and cross-department executive oversight.',
    parentSlug: null,
    color: 'amber',
    minApprovalLevel: 90,
    requiresSeniorApproval: true,
    sortOrder: 1,
  },
  {
    slug: 'security_risk',
    name: 'Security & Risk Governance',
    code: 'SEC',
    description: 'High security lockdown, audit enforcement, RBAC oversight, and incident containment.',
    parentSlug: 'executive',
    color: 'rose',
    minApprovalLevel: 80,
    requiresSeniorApproval: true,
    sortOrder: 2,
  },
  {
    slug: 'quant_research',
    name: 'Quant Research & Signals',
    code: 'QUANT',
    description: 'Trading signal engine, strategy calibration, TP/SL policy, and automated broadcast controls.',
    parentSlug: 'executive',
    color: 'emerald',
    minApprovalLevel: 70,
    requiresSeniorApproval: true,
    sortOrder: 3,
  },
  {
    slug: 'engineering',
    name: 'Engineering & Infrastructure',
    code: 'ENG',
    description: 'Platform uptime, maintenance deployments, feature toggles, and API integrations.',
    parentSlug: 'executive',
    color: 'sky',
    minApprovalLevel: 70,
    requiresSeniorApproval: true,
    sortOrder: 4,
  },
  {
    slug: 'operations',
    name: 'Platform Operations',
    code: 'OPS',
    description: 'Daily operational workflows, ticket routing, SLA enforcement, and account governance.',
    parentSlug: 'executive',
    color: 'indigo',
    minApprovalLevel: 65,
    requiresSeniorApproval: true,
    sortOrder: 5,
  },
  {
    slug: 'marketing_growth',
    name: 'Marketing & Growth',
    code: 'MKT',
    description: 'Campaigns, email automation, subscription packages, and partner growth programs.',
    parentSlug: 'operations',
    color: 'sky',
    minApprovalLevel: 60,
    requiresSeniorApproval: true,
    sortOrder: 6,
  },
  {
    slug: 'general_support',
    name: 'General Support',
    code: 'SUP',
    description: 'Member assistance, ticket triage, and frontline troubleshooting.',
    parentSlug: 'operations',
    color: 'slate',
    minApprovalLevel: 60,
    requiresSeniorApproval: true,
    sortOrder: 7,
  },
];

export async function ensureDepartmentsSeeded(): Promise<void> {
  if (deptSeedPromise) return deptSeedPromise;
  deptSeedPromise = (async () => {
    try {
      const existing = await db.select().from(rbacDepartments);
      if (existing.length === 0) {
        const idBySlug = new Map<string, number>();
        for (const def of DEFAULT_DEPARTMENTS) {
          const parentId = def.parentSlug ? idBySlug.get(def.parentSlug) ?? null : null;
          const [inserted] = await db
            .insert(rbacDepartments)
            .values({
              slug: def.slug,
              name: def.name,
              code: def.code,
              description: def.description,
              parentDepartmentId: parentId,
              color: def.color,
              minApprovalLevel: def.minApprovalLevel,
              requiresSeniorApproval: def.requiresSeniorApproval,
              isActive: true,
              sortOrder: def.sortOrder,
              createdByEmail: 'system',
            })
            .onConflictDoNothing({ target: rbacDepartments.slug })
            .returning({ id: rbacDepartments.id, slug: rbacDepartments.slug });
          if (inserted) {
            idBySlug.set(inserted.slug, inserted.id);
          }
        }
      }
    } catch (err) {
      deptSeedPromise = null;
      throw err;
    }
  })();
  return deptSeedPromise;
}

export async function getGovernanceControls(): Promise<GovernanceControlsDto> {
  const plat = await getPlatformSettings();
  return {
    siteClosed: Boolean(plat.siteClosed),
    siteClosedTitle: plat.siteClosedTitle || 'Platform Temporarily Closed',
    siteClosedMessage:
      plat.siteClosedMessage ||
      'Qubrix has been temporarily closed by administration. All automated trading signals and alert broadcasts are currently paused.',
    siteClosedEta: plat.siteClosedEta || '',
    signalsKillSwitch: Boolean(plat.signalsKillSwitch),
    signalsPausedReason: plat.signalsPausedReason || '',
    highSecurityMode: Boolean(plat.highSecurityMode),
    requireSeniorApprovalForChanges:
      typeof plat.requireSeniorApprovalForChanges === 'boolean'
        ? plat.requireSeniorApprovalForChanges
        : true,
    minApprovalHierarchyLevel: Math.max(
      20,
      Math.min(100, Number(plat.minApprovalHierarchyLevel || 70))
    ),
    requiredApproverCount: Math.max(1, Math.min(3, Number(plat.requiredApproverCount || 1))),
    maintenanceMode: Boolean(plat.maintenanceMode),
    lastEmergencyActionAt: plat.lastEmergencyActionAt ?? null,
    lastEmergencyActionBy: plat.lastEmergencyActionBy || '',
    updatedAt: plat.updatedAt,
  };
}

export async function applyGovernanceControls(
  patch: Partial<{
    siteClosed: boolean;
    siteClosedTitle: string;
    siteClosedMessage: string;
    siteClosedEta: string;
    signalsKillSwitch: boolean;
    signalsPausedReason: string;
    highSecurityMode: boolean;
    requireSeniorApprovalForChanges: boolean;
    minApprovalHierarchyLevel: number;
    requiredApproverCount: number;
    maintenanceMode: boolean;
  }>,
  actor: { userId?: number | null; email: string; reason?: string }
): Promise<GovernanceControlsDto> {
  const current = await getGovernanceControls();

  const updated = await updatePlatformSettings({
    ...(typeof patch.siteClosed === 'boolean' ? { siteClosed: patch.siteClosed } : {}),
    ...(typeof patch.siteClosedTitle === 'string' ? { siteClosedTitle: patch.siteClosedTitle } : {}),
    ...(typeof patch.siteClosedMessage === 'string'
      ? { siteClosedMessage: patch.siteClosedMessage }
      : {}),
    ...(typeof patch.siteClosedEta === 'string' ? { siteClosedEta: patch.siteClosedEta } : {}),
    ...(typeof patch.signalsKillSwitch === 'boolean'
      ? { signalsKillSwitch: patch.signalsKillSwitch }
      : {}),
    ...(typeof patch.signalsPausedReason === 'string'
      ? { signalsPausedReason: patch.signalsPausedReason }
      : {}),
    ...(typeof patch.highSecurityMode === 'boolean'
      ? { highSecurityMode: patch.highSecurityMode }
      : {}),
    ...(typeof patch.requireSeniorApprovalForChanges === 'boolean'
      ? { requireSeniorApprovalForChanges: patch.requireSeniorApprovalForChanges }
      : {}),
    ...(typeof patch.minApprovalHierarchyLevel === 'number'
      ? { minApprovalHierarchyLevel: patch.minApprovalHierarchyLevel }
      : {}),
    ...(typeof patch.requiredApproverCount === 'number'
      ? { requiredApproverCount: patch.requiredApproverCount }
      : {}),
    ...(typeof patch.maintenanceMode === 'boolean'
      ? { maintenanceMode: patch.maintenanceMode }
      : {}),
    lastEmergencyActionAt: new Date(),
    lastEmergencyActionBy: actor.email,
  });

  // Synchronize Telegram Emergency Stop whenever Full Signal Kill-Switch toggles
  if (typeof patch.signalsKillSwitch === 'boolean') {
    await db
      .update(telegramAutomationSettings)
      .set({
        emergencyStop: patch.signalsKillSwitch,
        updatedByEmail: actor.email,
        updatedAt: new Date(),
      })
      .where(eq(telegramAutomationSettings.settingsKey, 'primary'))
      .catch(() => undefined);
  }

  const changedSummary: string[] = [];
  if (typeof patch.siteClosed === 'boolean' && patch.siteClosed !== current.siteClosed) {
    changedSummary.push(`siteClosed=${patch.siteClosed}`);
  }
  if (
    typeof patch.signalsKillSwitch === 'boolean' &&
    patch.signalsKillSwitch !== current.signalsKillSwitch
  ) {
    changedSummary.push(`signalsKillSwitch=${patch.signalsKillSwitch}`);
  }
  if (
    typeof patch.highSecurityMode === 'boolean' &&
    patch.highSecurityMode !== current.highSecurityMode
  ) {
    changedSummary.push(`highSecurityMode=${patch.highSecurityMode}`);
  }
  if (
    typeof patch.requireSeniorApprovalForChanges === 'boolean' &&
    patch.requireSeniorApprovalForChanges !== current.requireSeniorApprovalForChanges
  ) {
    changedSummary.push(`requireSeniorApproval=${patch.requireSeniorApprovalForChanges}`);
  }
  if (
    typeof patch.minApprovalHierarchyLevel === 'number' &&
    patch.minApprovalHierarchyLevel !== current.minApprovalHierarchyLevel
  ) {
    changedSummary.push(`minApprovalLevel=L${patch.minApprovalHierarchyLevel}`);
  }
  if (
    typeof patch.requiredApproverCount === 'number' &&
    patch.requiredApproverCount !== current.requiredApproverCount
  ) {
    changedSummary.push(`requiredApprovers=${patch.requiredApproverCount}`);
  }

  await recordAdminAuditLog({
    actorUserId: actor.userId ?? null,
    actorEmail: actor.email,
    action:
      changedSummary.some((c) => c.startsWith('siteClosed') || c.startsWith('signalsKillSwitch'))
        ? 'kill_switch_updated'
        : 'governance_security_updated',
    target: 'platform_governance',
    details: `${changedSummary.join(', ') || 'Updated governance settings'}${actor.reason ? ` | Reason: ${actor.reason}` : ''}`,
  });

  return {
    siteClosed: Boolean(updated.siteClosed),
    siteClosedTitle: updated.siteClosedTitle || 'Platform Temporarily Closed',
    siteClosedMessage: updated.siteClosedMessage || '',
    siteClosedEta: updated.siteClosedEta || '',
    signalsKillSwitch: Boolean(updated.signalsKillSwitch),
    signalsPausedReason: updated.signalsPausedReason || '',
    highSecurityMode: Boolean(updated.highSecurityMode),
    requireSeniorApprovalForChanges: Boolean(updated.requireSeniorApprovalForChanges),
    minApprovalHierarchyLevel: Number(updated.minApprovalHierarchyLevel || 70),
    requiredApproverCount: Number(updated.requiredApproverCount || 1),
    maintenanceMode: Boolean(updated.maintenanceMode),
    lastEmergencyActionAt: updated.lastEmergencyActionAt ?? null,
    lastEmergencyActionBy: updated.lastEmergencyActionBy || '',
    updatedAt: updated.updatedAt,
  };
}

export async function listRbacDepartments(): Promise<RbacDepartmentDto[]> {
  await ensureDepartmentsSeeded();
  const [rows, accessRows, userRows] = await Promise.all([
    db.select().from(rbacDepartments).orderBy(rbacDepartments.sortOrder, rbacDepartments.name),
    db.select({ departmentSlug: rbacEmployeeAccess.departmentSlug }).from(rbacEmployeeAccess),
    db.select({ id: users.id, email: users.email, displayName: users.displayName }).from(users),
  ]);

  const byId = new Map(rows.map((r) => [r.id, r]));
  const userById = new Map(userRows.map((u) => [u.id, u]));
  const counts = new Map<string, number>();
  for (const a of accessRows) {
    counts.set(a.departmentSlug, (counts.get(a.departmentSlug) || 0) + 1);
  }

  return rows.map((r) => {
    const parent = r.parentDepartmentId ? byId.get(r.parentDepartmentId) : undefined;
    const headUser = r.headUserId ? userById.get(r.headUserId) : undefined;
    return {
      id: r.id,
      slug: r.slug,
      name: r.name,
      code: r.code,
      description: r.description,
      parentDepartmentId: r.parentDepartmentId ?? null,
      parentDepartmentName: parent?.name ?? null,
      headUserId: r.headUserId ?? null,
      headEmail: headUser?.email || r.headEmail || '',
      headName: headUser?.displayName || null,
      color: (VALID_COLORS.includes(r.color as DepartmentColor) ? r.color : 'sky') as DepartmentColor,
      minApprovalLevel: Number(r.minApprovalLevel || 70),
      requiresSeniorApproval: Boolean(r.requiresSeniorApproval),
      isActive: Boolean(r.isActive),
      sortOrder: Number(r.sortOrder || 10),
      memberCount: counts.get(r.slug) || 0,
      createdByEmail: r.createdByEmail || 'system',
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  });
}

async function hasCircularDepartmentParent(
  deptId: number,
  candidateParentId: number | null
): Promise<boolean> {
  if (!candidateParentId) return false;
  if (candidateParentId === deptId) return true;
  const rows = await db
    .select({ id: rbacDepartments.id, parentDepartmentId: rbacDepartments.parentDepartmentId })
    .from(rbacDepartments);
  const parentMap = new Map(rows.map((r) => [r.id, r.parentDepartmentId]));
  let current: number | null | undefined = candidateParentId;
  const seen = new Set<number>([deptId]);
  while (current) {
    if (seen.has(current)) return true;
    seen.add(current);
    current = parentMap.get(current);
  }
  return false;
}

export async function upsertRbacDepartment(params: {
  id?: number;
  slug?: string;
  name: string;
  code?: string;
  description?: string;
  parentDepartmentId?: number | null;
  headUserId?: number | null;
  color?: string;
  minApprovalLevel?: number;
  requiresSeniorApproval?: boolean;
  isActive?: boolean;
  sortOrder?: number;
  actorUserId?: number | null;
  actorEmail: string;
}): Promise<{ ok: boolean; department?: RbacDepartmentDto; error?: string }> {
  await ensureDepartmentsSeeded();
  const cleanName = String(params.name || '').trim().slice(0, 80);
  if (cleanName.length < 2) {
    return { ok: false, error: 'Department name must be at least 2 characters.' };
  }
  const cleanSlug = normalizeRoleSlug(params.slug || cleanName);
  if (!cleanSlug || cleanSlug.length < 2) {
    return { ok: false, error: 'Valid department slug is required.' };
  }
  const cleanCode = String(params.code || cleanSlug.slice(0, 5))
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8) || 'DEPT';
  const cleanColor = (
    VALID_COLORS.includes(params.color as DepartmentColor) ? params.color : 'sky'
  ) as DepartmentColor;
  const minApprovalLevel = Math.max(
    20,
    Math.min(100, Math.round(Number(params.minApprovalLevel ?? 70) || 70))
  );
  const sortOrder = Math.max(1, Math.min(999, Math.round(Number(params.sortOrder ?? 20) || 20)));
  const parentId =
    params.parentDepartmentId && Number.isFinite(Number(params.parentDepartmentId))
      ? Number(params.parentDepartmentId)
      : null;

  let headUserId: number | null =
    params.headUserId && Number.isFinite(Number(params.headUserId))
      ? Number(params.headUserId)
      : null;
  let headEmail = '';
  if (headUserId) {
    const [headUser] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, headUserId))
      .limit(1);
    if (headUser) {
      headEmail = headUser.email;
    } else {
      headUserId = null;
    }
  }

  let savedId: number;
  if (params.id && Number.isFinite(params.id)) {
    const [existing] = await db
      .select()
      .from(rbacDepartments)
      .where(eq(rbacDepartments.id, params.id))
      .limit(1);
    if (!existing) return { ok: false, error: 'Department not found.' };

    if (await hasCircularDepartmentParent(existing.id, parentId)) {
      return { ok: false, error: 'Circular department hierarchy detected. Choose a valid parent department.' };
    }

    const [updated] = await db
      .update(rbacDepartments)
      .set({
        name: cleanName,
        code: cleanCode,
        description: String(params.description ?? existing.description).trim().slice(0, 320),
        parentDepartmentId: parentId,
        headUserId,
        headEmail,
        color: cleanColor,
        minApprovalLevel,
        requiresSeniorApproval:
          typeof params.requiresSeniorApproval === 'boolean'
            ? params.requiresSeniorApproval
            : existing.requiresSeniorApproval,
        isActive: typeof params.isActive === 'boolean' ? params.isActive : existing.isActive,
        sortOrder,
        updatedAt: new Date(),
      })
      .where(eq(rbacDepartments.id, existing.id))
      .returning({ id: rbacDepartments.id });
    savedId = updated.id;

    // Keep cached department names aligned on assigned employees
    await db
      .update(rbacEmployeeAccess)
      .set({ departmentName: cleanName })
      .where(eq(rbacEmployeeAccess.departmentSlug, existing.slug));
  } else {
    const [dup] = await db
      .select({ id: rbacDepartments.id })
      .from(rbacDepartments)
      .where(eq(rbacDepartments.slug, cleanSlug))
      .limit(1);
    if (dup) {
      return { ok: false, error: `A department with slug "${cleanSlug}" already exists.` };
    }

    const [created] = await db
      .insert(rbacDepartments)
      .values({
        slug: cleanSlug,
        name: cleanName,
        code: cleanCode,
        description: String(params.description || '').trim().slice(0, 320),
        parentDepartmentId: parentId,
        headUserId,
        headEmail,
        color: cleanColor,
        minApprovalLevel,
        requiresSeniorApproval: params.requiresSeniorApproval !== false,
        isActive: params.isActive !== false,
        sortOrder,
        createdByEmail: params.actorEmail,
      })
      .returning({ id: rbacDepartments.id });
    savedId = created.id;
  }

  await recordAdminAuditLog({
    actorUserId: params.actorUserId ?? null,
    actorEmail: params.actorEmail,
    action: params.id ? 'rbac_department_updated' : 'rbac_department_created',
    target: cleanSlug,
    details: `${cleanName} [${cleanCode}] | minApproval=L${minApprovalLevel} | parent=${parentId ?? 'root'} | head=${headEmail || 'none'}`,
  });

  const all = await listRbacDepartments();
  return { ok: true, department: all.find((d) => d.id === savedId) };
}

export async function deleteRbacDepartment(params: {
  id: number;
  actorUserId?: number | null;
  actorEmail: string;
}): Promise<{ ok: boolean; error?: string }> {
  await ensureDepartmentsSeeded();
  const [existing] = await db
    .select()
    .from(rbacDepartments)
    .where(eq(rbacDepartments.id, params.id))
    .limit(1);
  if (!existing) return { ok: false, error: 'Department not found.' };
  if (existing.slug === 'executive') {
    return { ok: false, error: 'The root Executive department cannot be deleted.' };
  }

  // Re-parent any child departments to this department's parent cleanly
  await db
    .update(rbacDepartments)
    .set({ parentDepartmentId: existing.parentDepartmentId ?? null })
    .where(eq(rbacDepartments.parentDepartmentId, existing.id));

  await db
    .update(rbacEmployeeAccess)
    .set({ departmentSlug: 'general_support', departmentName: 'General Support' })
    .where(eq(rbacEmployeeAccess.departmentSlug, existing.slug));

  await db.delete(rbacDepartments).where(eq(rbacDepartments.id, existing.id));

  await recordAdminAuditLog({
    actorUserId: params.actorUserId ?? null,
    actorEmail: params.actorEmail,
    action: 'rbac_department_deleted',
    target: existing.slug,
    details: `Deleted department ${existing.name}`,
  });

  return { ok: true };
}

export async function getUserGovernanceAuthority(user: DbUserRow): Promise<{
  isRootAdmin: boolean;
  isAdmin: boolean;
  effectiveHierarchyLevel: number;
  departmentSlug: string;
  canApprove: boolean;
  canToggleEmergency: boolean;
  mustRequestApprovalForFeatures: boolean;
}> {
  const [rbacSummary, controls] = await Promise.all([
    getRbacSessionForUser(user),
    getGovernanceControls(),
  ]);
  const isRootAdmin = isBootstrapAdminEmail(user.email);
  const isAdmin = isRootAdmin || user.role === 'admin';
  const effectiveHierarchyLevel = isRootAdmin
    ? 100
    : Number(rbacSummary.effectiveHierarchyLevel ?? (isAdmin ? 100 : 20));
  const canApprove =
    isRootAdmin ||
    isAdmin ||
    Boolean(rbacSummary.canApproveChanges) ||
    Boolean(rbacSummary.permissions.approve_governance_requests) ||
    effectiveHierarchyLevel >= controls.minApprovalHierarchyLevel;
  const canToggleEmergency =
    isRootAdmin ||
    (isAdmin && !controls.highSecurityMode) ||
    Boolean(rbacSummary.permissions.manage_kill_switch);

  const mustRequestApprovalForFeatures =
    !isRootAdmin &&
    (controls.highSecurityMode ||
      (controls.requireSeniorApprovalForChanges &&
        effectiveHierarchyLevel < controls.minApprovalHierarchyLevel));

  return {
    isRootAdmin,
    isAdmin,
    effectiveHierarchyLevel,
    departmentSlug: rbacSummary.departmentSlug || 'general_support',
    canApprove,
    canToggleEmergency,
    mustRequestApprovalForFeatures,
  };
}

function mapApprovalRow(row: typeof governanceApprovalRequests.$inferSelect): GovernanceApprovalRequestDto {
  const approvals = Array.isArray(row.approvalsJson) ? row.approvalsJson : [];
  return {
    id: row.id,
    requestCode: row.requestCode,
    status: row.status as ApprovalStatus,
    category: row.category as ApprovalCategory,
    actionType: row.actionType,
    targetKey: row.targetKey,
    title: row.title,
    reason: row.reason,
    beforeSnapshot: row.beforeSnapshotJson || {},
    proposedPayload: row.proposedPayloadJson || {},
    requestedByUserId: row.requestedByUserId ?? null,
    requestedByEmail: row.requestedByEmail,
    requestedByName: row.requestedByName || row.requestedByEmail,
    requesterDepartmentSlug: row.requesterDepartmentSlug || 'general_support',
    requesterHierarchyLevel: Number(row.requesterHierarchyLevel || 20),
    departmentSlug: row.departmentSlug || 'executive',
    requiredSeniorityLevel: Number(row.requiredSeniorityLevel || 70),
    requiredApprovals: Math.max(1, Number(row.requiredApprovals || 1)),
    highSecuritySnapshot: Boolean(row.highSecuritySnapshot),
    approvals,
    approvedCount: approvals.filter((a) => a.decision === 'approved').length,
    rejectedCount: approvals.filter((a) => a.decision === 'rejected').length,
    reviewedByEmail: row.reviewedByEmail ?? null,
    reviewComment: row.reviewComment || '',
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    executedAt: row.executedAt ? row.executedAt.toISOString() : null,
    executionError: row.executionError ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function createApprovalRequest(params: {
  requester: DbUserRow;
  category: ApprovalCategory;
  actionType: string;
  targetKey?: string;
  title: string;
  reason: string;
  departmentSlug?: string;
  beforeSnapshot?: Record<string, unknown>;
  proposedPayload: Record<string, unknown>;
}): Promise<GovernanceApprovalRequestDto> {
  await ensureDepartmentsSeeded();
  const [authority, controls, depts] = await Promise.all([
    getUserGovernanceAuthority(params.requester),
    getGovernanceControls(),
    listRbacDepartments(),
  ]);

  const targetDeptSlug = params.departmentSlug
    ? normalizeRoleSlug(params.departmentSlug)
    : authority.departmentSlug || 'executive';
  const targetDept = depts.find((d) => d.slug === targetDeptSlug);

  const isCritical =
    params.category === 'kill_switch' ||
    params.category === 'security_mode' ||
    params.category === 'rbac_role';

  const baseReqLevel = Math.max(
    controls.minApprovalHierarchyLevel,
    targetDept?.minApprovalLevel || 70,
    isCritical ? 85 : 70
  );
  // In High Security Mode, ensure critical changes require at least 2 approvals when feasible
  const requiredApprovals = controls.highSecurityMode
    ? Math.max(2, controls.requiredApproverCount)
    : Math.max(1, controls.requiredApproverCount);

  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  const year = new Date().getUTCFullYear();
  const requestCode = `APR-${year}-${Date.now().toString().slice(-4)}${rand}`;

  let beforeSnapshot = params.beforeSnapshot || {};
  if (
    Object.keys(beforeSnapshot).length === 0 &&
    params.actionType === 'feature.set_mode' &&
    params.targetKey
  ) {
    const [feat] = await db
      .select()
      .from(featureControls)
      .where(eq(featureControls.key, params.targetKey))
      .limit(1);
    if (feat) {
      beforeSnapshot = { featureKey: feat.key, globalMode: feat.globalMode };
    }
  } else if (
    Object.keys(beforeSnapshot).length === 0 &&
    params.actionType === 'platform.update_controls'
  ) {
    beforeSnapshot = {
      siteClosed: controls.siteClosed,
      signalsKillSwitch: controls.signalsKillSwitch,
      highSecurityMode: controls.highSecurityMode,
      maintenanceMode: controls.maintenanceMode,
    };
  }

  const [created] = await db
    .insert(governanceApprovalRequests)
    .values({
      requestCode,
      status: 'pending',
      category: params.category,
      actionType: params.actionType,
      targetKey: String(params.targetKey || '').slice(0, 120),
      title: String(params.title || '').trim().slice(0, 180) || 'Requested Platform Change',
      reason: String(params.reason || '').trim().slice(0, 600),
      beforeSnapshotJson: beforeSnapshot,
      proposedPayloadJson: params.proposedPayload || {},
      requestedByUserId: params.requester.id,
      requestedByEmail: params.requester.email,
      requestedByName: params.requester.displayName || params.requester.email.split('@')[0],
      requesterDepartmentSlug: authority.departmentSlug,
      requesterHierarchyLevel: authority.effectiveHierarchyLevel,
      departmentSlug: targetDept ? targetDept.slug : 'executive',
      requiredSeniorityLevel: Math.min(100, baseReqLevel),
      requiredApprovals,
      highSecuritySnapshot: controls.highSecurityMode,
      approvalsJson: [],
    })
    .returning();

  await recordAdminAuditLog({
    actorUserId: params.requester.id,
    actorEmail: params.requester.email,
    action: 'governance_approval_requested',
    target: `${requestCode} (${params.actionType})`,
    details: `${params.title} | target=${params.targetKey || 'system'} | requires L${baseReqLevel}+ (${requiredApprovals} approver${requiredApprovals > 1 ? 's' : ''})`,
  });

  return mapApprovalRow(created);
}

async function executeApprovedGovernanceAction(
  reqRow: typeof governanceApprovalRequests.$inferSelect,
  reviewer: DbUserRow
): Promise<void> {
  const payload = (reqRow.proposedPayloadJson || {}) as Record<string, unknown>;
  const action = reqRow.actionType;

  if (action === 'platform.update_controls') {
    await applyGovernanceControls(
      {
        ...(typeof payload.siteClosed === 'boolean' ? { siteClosed: payload.siteClosed } : {}),
        ...(typeof payload.siteClosedTitle === 'string'
          ? { siteClosedTitle: payload.siteClosedTitle }
          : {}),
        ...(typeof payload.siteClosedMessage === 'string'
          ? { siteClosedMessage: payload.siteClosedMessage }
          : {}),
        ...(typeof payload.siteClosedEta === 'string' ? { siteClosedEta: payload.siteClosedEta } : {}),
        ...(typeof payload.signalsKillSwitch === 'boolean'
          ? { signalsKillSwitch: payload.signalsKillSwitch }
          : {}),
        ...(typeof payload.signalsPausedReason === 'string'
          ? { signalsPausedReason: payload.signalsPausedReason }
          : {}),
        ...(typeof payload.highSecurityMode === 'boolean'
          ? { highSecurityMode: payload.highSecurityMode }
          : {}),
        ...(typeof payload.requireSeniorApprovalForChanges === 'boolean'
          ? { requireSeniorApprovalForChanges: payload.requireSeniorApprovalForChanges }
          : {}),
        ...(typeof payload.minApprovalHierarchyLevel === 'number'
          ? { minApprovalHierarchyLevel: payload.minApprovalHierarchyLevel }
          : {}),
        ...(typeof payload.requiredApproverCount === 'number'
          ? { requiredApproverCount: payload.requiredApproverCount }
          : {}),
        ...(typeof payload.maintenanceMode === 'boolean'
          ? { maintenanceMode: payload.maintenanceMode }
          : {}),
      },
      {
        userId: reviewer.id,
        email: `${reviewer.email} (via ${reqRow.requestCode})`,
        reason: reqRow.reason,
      }
    );
    return;
  }

  if (action === 'feature.set_mode') {
    const key = String(payload.featureKey || reqRow.targetKey || '') as FeatureKey;
    const globalMode = String(payload.globalMode || '') as GlobalFeatureMode;
    if (!FEATURE_KEYS.includes(key)) throw new Error(`Invalid feature key: ${key}`);
    if (!['everyone_on', 'package_controlled', 'global_off'].includes(globalMode)) {
      throw new Error(`Invalid global mode: ${globalMode}`);
    }
    await updateGlobalFeatureMode(key, globalMode);
    await recordAdminAuditLog({
      actorUserId: reviewer.id,
      actorEmail: reviewer.email,
      action: 'governance_feature_executed',
      target: key,
      details: `Executed ${reqRow.requestCode}: set ${key} to ${globalMode} (requested by ${reqRow.requestedByEmail})`,
    });
    return;
  }

  if (action === 'feature.bulk_mode') {
    const globalMode = String(payload.globalMode || '') as GlobalFeatureMode;
    if (!['everyone_on', 'package_controlled', 'global_off'].includes(globalMode)) {
      throw new Error(`Invalid bulk mode: ${globalMode}`);
    }
    await applyBulkGlobalFeatureMode(globalMode);
    await recordAdminAuditLog({
      actorUserId: reviewer.id,
      actorEmail: reviewer.email,
      action: 'governance_feature_bulk_executed',
      target: 'all_features',
      details: `Executed ${reqRow.requestCode}: set all features to ${globalMode} (requested by ${reqRow.requestedByEmail})`,
    });
    return;
  }

  if (action === 'rbac.create_role') {
    await createRbacRole({
      name: String(payload.name || ''),
      slug: payload.slug ? String(payload.slug) : undefined,
      description: payload.description ? String(payload.description) : undefined,
      hierarchyLevel:
        typeof payload.hierarchyLevel === 'number' ? payload.hierarchyLevel : undefined,
      permissions:
        payload.permissions && typeof payload.permissions === 'object'
          ? (payload.permissions as Record<string, unknown>)
          : undefined,
      actorUserId: reviewer.id,
      actorEmail: reviewer.email,
    });
    return;
  }

  if (action === 'rbac.update_role') {
    await updateRbacRole({
      slug: String(payload.slug || reqRow.targetKey || ''),
      name: payload.name ? String(payload.name) : undefined,
      description: payload.description ? String(payload.description) : undefined,
      hierarchyLevel:
        typeof payload.hierarchyLevel === 'number' ? payload.hierarchyLevel : undefined,
      isActive: typeof payload.isActive === 'boolean' ? payload.isActive : undefined,
      permissions:
        payload.permissions && typeof payload.permissions === 'object'
          ? (payload.permissions as Record<string, unknown>)
          : undefined,
      actorUserId: reviewer.id,
      actorEmail: reviewer.email,
    });
    return;
  }

  if (action === 'rbac.update_employee') {
    const res = await updateEmployeeAccessAndRoles({
      targetUserId: Number(payload.targetUserId || reqRow.targetKey),
      roleSlugs: Array.isArray(payload.roleSlugs) ? (payload.roleSlugs as string[]) : undefined,
      primaryRoleSlug: payload.primaryRoleSlug ? String(payload.primaryRoleSlug) : undefined,
      departmentSlug: payload.departmentSlug ? String(payload.departmentSlug) : undefined,
      hierarchyTitle: payload.hierarchyTitle ? String(payload.hierarchyTitle) : undefined,
      seniorityLevel:
        typeof payload.seniorityLevel === 'number' ? payload.seniorityLevel : undefined,
      reportsToUserId:
        payload.reportsToUserId === null || typeof payload.reportsToUserId === 'number'
          ? (payload.reportsToUserId as number | null)
          : undefined,
      canApproveChanges:
        typeof payload.canApproveChanges === 'boolean' ? payload.canApproveChanges : undefined,
      isEmployeeActive:
        typeof payload.isEmployeeActive === 'boolean' ? payload.isEmployeeActive : undefined,
      actorUserId: reviewer.id,
      actorEmail: reviewer.email,
    });
    if (!res.ok) throw new Error(res.error || 'Failed to update employee access.');
    return;
  }

  if (action === 'department.upsert') {
    const res = await upsertRbacDepartment({
      ...(typeof payload.id === 'number' ? { id: payload.id } : {}),
      name: String(payload.name || ''),
      slug: payload.slug ? String(payload.slug) : undefined,
      code: payload.code ? String(payload.code) : undefined,
      description: payload.description ? String(payload.description) : undefined,
      parentDepartmentId:
        payload.parentDepartmentId === null || typeof payload.parentDepartmentId === 'number'
          ? (payload.parentDepartmentId as number | null)
          : undefined,
      headUserId:
        payload.headUserId === null || typeof payload.headUserId === 'number'
          ? (payload.headUserId as number | null)
          : undefined,
      color: payload.color ? String(payload.color) : undefined,
      minApprovalLevel:
        typeof payload.minApprovalLevel === 'number' ? payload.minApprovalLevel : undefined,
      requiresSeniorApproval:
        typeof payload.requiresSeniorApproval === 'boolean'
          ? payload.requiresSeniorApproval
          : undefined,
      isActive: typeof payload.isActive === 'boolean' ? payload.isActive : undefined,
      sortOrder: typeof payload.sortOrder === 'number' ? payload.sortOrder : undefined,
      actorUserId: reviewer.id,
      actorEmail: reviewer.email,
    });
    if (!res.ok) throw new Error(res.error || 'Failed to update department.');
    return;
  }

  // Custom/general operational approval requests require no automated mutator
  await recordAdminAuditLog({
    actorUserId: reviewer.id,
    actorEmail: reviewer.email,
    action: 'governance_custom_approved',
    target: reqRow.requestCode,
    details: `Approved custom request: ${reqRow.title} (requested by ${reqRow.requestedByEmail})`,
  });
}

export async function reviewApprovalRequest(params: {
  requestId: number;
  reviewer: DbUserRow;
  decision: 'approved' | 'rejected';
  comment?: string;
}): Promise<{ ok: boolean; status?: number; request?: GovernanceApprovalRequestDto; error?: string }> {
  const [reqRow] = await db
    .select()
    .from(governanceApprovalRequests)
    .where(eq(governanceApprovalRequests.id, params.requestId))
    .limit(1);
  if (!reqRow) return { ok: false, status: 404, error: 'Approval request not found.' };
  if (reqRow.status !== 'pending') {
    return { ok: false, status: 400, error: `Request is already ${reqRow.status}.` };
  }

  const authority = await getUserGovernanceAuthority(params.reviewer);

  // Maker-Checker rule: Strictly block self-approval
  if (reqRow.requestedByUserId && reqRow.requestedByUserId === params.reviewer.id) {
    return {
      ok: false,
      status: 403,
      error: 'Self-approval is blocked. A different senior approver must review this request.',
    };
  }

  // Check seniority / approval privilege
  if (
    !authority.isRootAdmin &&
    !authority.canApprove &&
    authority.effectiveHierarchyLevel < reqRow.requiredSeniorityLevel
  ) {
    return {
      ok: false,
      status: 403,
      error: `Senior authority L${reqRow.requiredSeniorityLevel}+ required to review this request (your level: L${authority.effectiveHierarchyLevel}).`,
    };
  }
  if (!authority.isRootAdmin && authority.effectiveHierarchyLevel < reqRow.requiredSeniorityLevel) {
    return {
      ok: false,
      status: 403,
      error: `Insufficient hierarchy rank: requires L${reqRow.requiredSeniorityLevel}+ (yours is L${authority.effectiveHierarchyLevel}).`,
    };
  }

  const existingApprovals = Array.isArray(reqRow.approvalsJson) ? [...reqRow.approvalsJson] : [];
  if (existingApprovals.some((a) => a.userId === params.reviewer.id)) {
    return {
      ok: false,
      status: 400,
      error: 'You have already recorded a decision on this request.',
    };
  }

  const entry: ApprovalDecisionEntry = {
    userId: params.reviewer.id,
    email: params.reviewer.email,
    name: params.reviewer.displayName || params.reviewer.email.split('@')[0],
    hierarchyLevel: authority.effectiveHierarchyLevel,
    decision: params.decision,
    comment: String(params.comment || '').trim().slice(0, 400),
    decidedAt: new Date().toISOString(),
  };
  existingApprovals.push(entry);

  const now = new Date();
  if (params.decision === 'rejected') {
    const [updated] = await db
      .update(governanceApprovalRequests)
      .set({
        status: 'rejected',
        approvalsJson: existingApprovals,
        reviewedByUserId: params.reviewer.id,
        reviewedByEmail: params.reviewer.email,
        reviewComment: entry.comment,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(governanceApprovalRequests.id, reqRow.id))
      .returning();

    await recordAdminAuditLog({
      actorUserId: params.reviewer.id,
      actorEmail: params.reviewer.email,
      action: 'governance_approval_rejected',
      target: reqRow.requestCode,
      details: `Rejected "${reqRow.title}" | ${entry.comment || 'No comment'}`,
    });

    return { ok: true, request: mapApprovalRow(updated) };
  }

  const approvedCount = existingApprovals.filter((a) => a.decision === 'approved').length;
  // Root super admin can finalize immediately only when not in dual-control or if enough approvers aren't configured
  const quorumReached = approvedCount >= reqRow.requiredApprovals;

  if (!quorumReached) {
    const [updated] = await db
      .update(governanceApprovalRequests)
      .set({
        approvalsJson: existingApprovals,
        reviewedByUserId: params.reviewer.id,
        reviewedByEmail: params.reviewer.email,
        reviewComment: entry.comment,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(governanceApprovalRequests.id, reqRow.id))
      .returning();

    await recordAdminAuditLog({
      actorUserId: params.reviewer.id,
      actorEmail: params.reviewer.email,
      action: 'governance_approval_vote',
      target: reqRow.requestCode,
      details: `Approved (${approvedCount}/${reqRow.requiredApprovals}) "${reqRow.title}"`,
    });

    return { ok: true, request: mapApprovalRow(updated) };
  }

  // Quorum reached -> execute real action atomically!
  try {
    await executeApprovedGovernanceAction(reqRow, params.reviewer);
    const [executed] = await db
      .update(governanceApprovalRequests)
      .set({
        status: 'executed',
        approvalsJson: existingApprovals,
        reviewedByUserId: params.reviewer.id,
        reviewedByEmail: params.reviewer.email,
        reviewComment: entry.comment,
        reviewedAt: now,
        executedAt: new Date(),
        executionError: null,
        updatedAt: new Date(),
      })
      .where(eq(governanceApprovalRequests.id, reqRow.id))
      .returning();

    await recordAdminAuditLog({
      actorUserId: params.reviewer.id,
      actorEmail: params.reviewer.email,
      action: 'governance_approval_executed',
      target: reqRow.requestCode,
      details: `Quorum met (${approvedCount}/${reqRow.requiredApprovals}) and executed "${reqRow.title}"`,
    });

    return { ok: true, request: mapApprovalRow(executed) };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Execution failed.';
    const [failed] = await db
      .update(governanceApprovalRequests)
      .set({
        status: 'failed',
        approvalsJson: existingApprovals,
        reviewedByUserId: params.reviewer.id,
        reviewedByEmail: params.reviewer.email,
        reviewComment: entry.comment,
        reviewedAt: now,
        executionError: message.slice(0, 400),
        updatedAt: new Date(),
      })
      .where(eq(governanceApprovalRequests.id, reqRow.id))
      .returning();
    return { ok: false, status: 500, error: message, request: mapApprovalRow(failed) };
  }
}

export async function cancelApprovalRequest(params: {
  requestId: number;
  actor: DbUserRow;
}): Promise<{ ok: boolean; status?: number; error?: string }> {
  const [reqRow] = await db
    .select()
    .from(governanceApprovalRequests)
    .where(eq(governanceApprovalRequests.id, params.requestId))
    .limit(1);
  if (!reqRow) return { ok: false, status: 404, error: 'Request not found.' };
  if (reqRow.status !== 'pending') {
    return { ok: false, status: 400, error: 'Only pending requests can be cancelled.' };
  }
  const isOwner = reqRow.requestedByUserId === params.actor.id;
  const isAdmin = params.actor.role === 'admin' || isBootstrapAdminEmail(params.actor.email);
  if (!isOwner && !isAdmin) {
    return { ok: false, status: 403, error: 'Only the requester or an admin can cancel this request.' };
  }
  await db
    .update(governanceApprovalRequests)
    .set({ status: 'cancelled', updatedAt: new Date() })
    .where(eq(governanceApprovalRequests.id, reqRow.id));
  await recordAdminAuditLog({
    actorUserId: params.actor.id,
    actorEmail: params.actor.email,
    action: 'governance_approval_cancelled',
    target: reqRow.requestCode,
    details: `Cancelled request "${reqRow.title}"`,
  });
  return { ok: true };
}

export async function getGovernanceOverview(currentUser: DbUserRow): Promise<GovernanceOverviewDto> {
  await ensureDepartmentsSeeded();
  const [
    controls,
    departments,
    reqRows,
    pendingCountRows,
    userRows,
    accessRows,
    hrRows,
    roleRows,
    userRoleRows,
    auditRows,
    currentUserAuthority,
  ] = await Promise.all([
    getGovernanceControls(),
    listRbacDepartments(),
    db
      .select()
      .from(governanceApprovalRequests)
      .orderBy(desc(governanceApprovalRequests.createdAt))
      .limit(100),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(governanceApprovalRequests)
      .where(eq(governanceApprovalRequests.status, 'pending')),
    db.select().from(users).orderBy(users.email),
    db.select().from(rbacEmployeeAccess),
    db.select().from(hrEmployees),
    db.select().from(rbacRoles),
    db.select().from(rbacUserRoles),
    db.select().from(adminAuditLogs).orderBy(desc(adminAuditLogs.createdAt)).limit(80),
    getUserGovernanceAuthority(currentUser),
  ]);

  const roleBySlug = new Map(roleRows.map((r) => [r.slug, r]));
  const accessByUserId = new Map(accessRows.map((a) => [a.userId, a]));
  const hrByUserId = new Map(hrRows.filter((h) => h.userId).map((h) => [h.userId as number, h]));
  const userById = new Map(userRows.map((u) => [u.id, u]));
  const userRoleSlugsMap = new Map<number, string[]>();
  for (const ur of userRoleRows) {
    const arr = userRoleSlugsMap.get(ur.userId) || [];
    arr.push(ur.roleSlug);
    userRoleSlugsMap.set(ur.userId, arr);
  }

  // Staff hierarchy tree list (admins, support, HR employees, or explicitly configured staff)
  const staffHierarchy: HierarchyStaffNodeDto[] = userRows
    .filter((u) => {
      const hasAccess = accessByUserId.has(u.id);
      const hasHr = hrByUserId.has(u.id);
      const extraRoles = (userRoleSlugsMap.get(u.id) || []).some(
        (s) => !['member', 'apptester'].includes(s)
      );
      return (
        u.role === 'admin' ||
        u.role === 'support' ||
        isBootstrapAdminEmail(u.email) ||
        hasHr ||
        extraRoles ||
        (hasAccess && (accessByUserId.get(u.id)!.seniorityLevel >= 35 || accessByUserId.get(u.id)!.canApproveChanges))
      );
    })
    .map((u) => {
      const access = accessByUserId.get(u.id);
      const hr = hrByUserId.get(u.id);
      const isRoot = isBootstrapAdminEmail(u.email);
      const roleSlugs = new Set<string>([
        ...(u.role ? [u.role] : []),
        ...(userRoleSlugsMap.get(u.id) || []),
        ...(isRoot ? ['admin'] : []),
      ]);
      const assignedRoleNames: string[] = [];
      let maxRoleLevel = 10;
      for (const slug of roleSlugs) {
        const def = roleBySlug.get(slug);
        if (def) {
          assignedRoleNames.push(def.name);
          if (def.isActive && Number(def.hierarchyLevel || 0) > maxRoleLevel) {
            maxRoleLevel = Number(def.hierarchyLevel || 0);
          }
        }
      }
      const seniorityLevel = isRoot
        ? 100
        : Number(access?.seniorityLevel ?? (u.role === 'admin' ? 100 : 50));
      const effectiveHierarchyLevel = isRoot ? 100 : Math.max(maxRoleLevel, seniorityLevel);
      const reportsTo = access?.reportsToUserId ? userById.get(access.reportsToUserId) : undefined;
      return {
        userId: u.id,
        email: u.email,
        displayName: u.displayName || hr?.fullName || null,
        baseRole: u.role,
        departmentSlug: access?.departmentSlug || (u.role === 'admin' ? 'executive' : 'general_support'),
        departmentName:
          access?.departmentName ||
          hr?.department ||
          (u.role === 'admin' ? 'Executive & Admin' : 'General Support'),
        hierarchyTitle: access?.hierarchyTitle || hr?.jobTitle || (isRoot ? 'Owner / Super Admin' : ''),
        seniorityLevel,
        effectiveHierarchyLevel,
        reportsToUserId: access?.reportsToUserId ?? null,
        reportsToName: reportsTo ? reportsTo.displayName || reportsTo.email : null,
        canApproveChanges: isRoot || u.role === 'admin' || Boolean(access?.canApproveChanges),
        isEmployeeActive: access ? access.isEmployeeActive : true,
        isUserSuspended: Boolean(u.isSuspended),
        assignedRoleNames,
      };
    })
    .sort((a, b) => b.effectiveHierarchyLevel - a.effectiveHierarchyLevel);

  const filteredAudits = auditRows
    .filter(
      (a) =>
        a.action.startsWith('kill_switch') ||
        a.action.startsWith('governance_') ||
        a.action.startsWith('rbac_department') ||
        a.action.startsWith('rbac_employee') ||
        a.action.startsWith('rbac_role') ||
        a.action === 'feature_mode' ||
        a.action === 'bulk_feature_mode'
    )
    .slice(0, 40)
    .map((a) => ({
      id: a.id,
      actorEmail: a.actorEmail,
      action: a.action,
      target: a.target,
      details: a.details,
      createdAt: a.createdAt.toISOString(),
    }));

  return {
    controls,
    pendingApprovalCount: Number(pendingCountRows[0]?.count ?? 0),
    requests: reqRows.map(mapApprovalRow),
    departments,
    staffHierarchy,
    currentUserAuthority: {
      userId: currentUser.id,
      email: currentUser.email,
      ...currentUserAuthority,
    },
    auditLogs: filteredAudits,
  };
}
