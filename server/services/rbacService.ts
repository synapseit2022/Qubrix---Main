import { desc, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  adminAuditLogs,
  hrEmployees,
  rbacDepartments,
  rbacEmployeeAccess,
  rbacRoles,
  rbacUserRoles,
  supportDepartments,
  users,
} from '../../src/db/schema.ts';
import { isBootstrapAdminEmail } from '../../src/db/users.ts';
import {
  ALL_RBAC_PERMISSION_KEYS,
  RbacAuditEntryDto,
  RbacEmployeeAccessRecordDto,
  RbacPermissionKey,
  RbacRoleDto,
  RbacSessionSummary,
  emptyRbacPermissionMap,
  normalizeRoleSlug,
  resolveEffectiveRbacPermissions,
} from '../../src/types/rbac.ts';
import { DbUserRow, recordAdminAuditLog } from './accessControlService.ts';

let rbacSeedPromise: Promise<void> | null = null;

function buildPermissionMap(
  allowed: RbacPermissionKey[] | 'all' | 'none'
): Record<RbacPermissionKey, boolean> {
  if (allowed === 'all') return emptyRbacPermissionMap(true);
  const map = emptyRbacPermissionMap(false);
  if (allowed === 'none') return map;
  for (const key of allowed) {
    map[key] = true;
  }
  return map;
}

const DEFAULT_RBAC_ROLES: Array<{
  slug: string;
  name: string;
  description: string;
  isSystem: boolean;
  hierarchyLevel: number;
  permissions: Record<RbacPermissionKey, boolean>;
}> = [
  {
    slug: 'admin',
    name: 'Platform Administrator',
    description: 'Full unrestricted control across RBAC, University CRM, Support Routing, Billing, Upgrades, and Security.',
    isSystem: true,
    hierarchyLevel: 100,
    permissions: buildPermissionMap('all'),
  },
  {
    slug: 'support',
    name: 'Support & Comms Specialist',
    description: 'Manages company support inbox, department ticket handling, and internal operational workspaces.',
    isSystem: true,
    hierarchyLevel: 60,
    permissions: buildPermissionMap([
      'view_support_inbox',
      'manage_support_tickets',
      'view_bos_workspace',
      'view_hrm_workspace',
      'view_university_crm',
    ]),
  },
  {
    slug: 'apptester',
    name: 'AppTester QA',
    description: 'Unlocks all trading & analytics modules for QA validation without staff/admin privileges.',
    isSystem: true,
    hierarchyLevel: 30,
    permissions: buildPermissionMap('none'),
  },
  {
    slug: 'member',
    name: 'Standard Member',
    description: 'Default subscriber access governed by subscription package rules.',
    isSystem: true,
    hierarchyLevel: 10,
    permissions: buildPermissionMap('none'),
  },
  {
    slug: 'university_partner_lead',
    name: 'University Partnerships Lead',
    description: 'Full leadership access over University & Club CRM, budgets, certificates, emails, and partner support routing.',
    isSystem: false,
    hierarchyLevel: 75,
    permissions: buildPermissionMap([
      'view_university_crm',
      'manage_university_crm',
      'manage_uni_budgets_payouts',
      'manage_uni_merch_shipping',
      'issue_uni_certificates',
      'send_uni_emails',
      'view_support_inbox',
      'manage_support_tickets',
      'view_bos_workspace',
    ]),
  },
  {
    slug: 'campus_coordinator',
    name: 'Campus & Merch Coordinator',
    description: 'Manages university contacts, applications, merchandise inventory, international shipping, and follow-ups.',
    isSystem: false,
    hierarchyLevel: 50,
    permissions: buildPermissionMap([
      'view_university_crm',
      'manage_university_crm',
      'manage_uni_merch_shipping',
      'send_uni_emails',
      'view_support_inbox',
    ]),
  },
  {
    slug: 'finance_ops',
    name: 'Finance & Payouts Controller',
    description: 'Controls billing ledger, refunds, agency payouts, sponsorship budgets, and club reward disbursements.',
    isSystem: false,
    hierarchyLevel: 70,
    permissions: buildPermissionMap([
      'view_billing_ledger',
      'issue_billing_refunds',
      'manage_agencies_crm',
      'view_university_crm',
      'manage_uni_budgets_payouts',
      'view_hrm_workspace',
      'manage_hrm_payroll',
      'view_support_inbox',
    ]),
  },
];

export async function ensureRbacSeeded(): Promise<void> {
  if (rbacSeedPromise) return rbacSeedPromise;
  rbacSeedPromise = (async () => {
    try {
      for (const roleDef of DEFAULT_RBAC_ROLES) {
        await db
          .insert(rbacRoles)
          .values({
            slug: roleDef.slug,
            name: roleDef.name,
            description: roleDef.description,
            isSystem: roleDef.isSystem,
            hierarchyLevel: roleDef.hierarchyLevel,
            permissionsJson: roleDef.permissions,
            isActive: true,
            createdByEmail: 'system',
          })
          .onConflictDoNothing({ target: rbacRoles.slug });
      }
    } catch (err) {
      rbacSeedPromise = null;
      throw err;
    }
  })();
  return rbacSeedPromise;
}

function sanitizePermissionsInput(
  raw: Record<string, unknown> | undefined | null
): Record<RbacPermissionKey, boolean> {
  const out = emptyRbacPermissionMap(false);
  if (!raw || typeof raw !== 'object') return out;
  for (const key of ALL_RBAC_PERMISSION_KEYS) {
    out[key] = Boolean(raw[key]);
  }
  return out;
}

function sanitizeDirectOverridesInput(
  raw: Record<string, unknown> | undefined | null
): Partial<Record<RbacPermissionKey, boolean>> {
  const out: Partial<Record<RbacPermissionKey, boolean>> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const key of ALL_RBAC_PERMISSION_KEYS) {
    if (typeof raw[key] === 'boolean') {
      out[key] = raw[key] as boolean;
    }
  }
  return out;
}

export async function getRbacSessionForUser(userRow: DbUserRow): Promise<RbacSessionSummary> {
  await ensureRbacSeeded();
  const isRoot = isBootstrapAdminEmail(userRow.email);
  const [assignedRows, accessRows, allRoles] = await Promise.all([
    db.select().from(rbacUserRoles).where(eq(rbacUserRoles.userId, userRow.id)),
    db.select().from(rbacEmployeeAccess).where(eq(rbacEmployeeAccess.userId, userRow.id)).limit(1),
    db.select().from(rbacRoles),
  ]);

  const roleBySlug = new Map(allRoles.map((r) => [r.slug, r]));
  const accessRow = accessRows[0];

  const roleSlugs = new Set<string>();
  if (userRow.role && roleBySlug.has(userRow.role)) {
    roleSlugs.add(userRow.role);
  }
  for (const r of assignedRows) {
    if (roleBySlug.has(r.roleSlug)) {
      roleSlugs.add(r.roleSlug);
    }
  }
  if (isRoot) {
    roleSlugs.add('admin');
  }

  const activeRolePerms: Array<Record<string, boolean>> = [];
  let maxRoleLevel = 10;
  for (const slug of roleSlugs) {
    const def = roleBySlug.get(slug);
    if (def && def.isActive) {
      activeRolePerms.push(def.permissionsJson || {});
      if (Number(def.hierarchyLevel || 0) > maxRoleLevel) {
        maxRoleLevel = Number(def.hierarchyLevel || 0);
      }
    }
  }
  const explicitSeniority = Number(accessRow?.seniorityLevel ?? (isRoot ? 100 : userRow.role === 'admin' ? 100 : 30));
  const effectiveHierarchyLevel = isRoot
    ? 100
    : Math.max(maxRoleLevel, explicitSeniority);

  const effective = resolveEffectiveRbacPermissions({
    baseRole: userRow.role,
    isBootstrapAdmin: isRoot,
    isSuspended: Boolean(userRow.isSuspended),
    isEmployeeActive: accessRow ? accessRow.isEmployeeActive : true,
    rolesPermissions: activeRolePerms,
    directPermissions: accessRow?.directPermissionsJson || null,
  });

  return {
    assignedRoleSlugs: Array.from(roleSlugs),
    departmentSlug: accessRow?.departmentSlug || (userRow.role === 'admin' ? 'executive' : 'general_support'),
    departmentName: accessRow?.departmentName || (userRow.role === 'admin' ? 'Executive & Admin' : 'General Support'),
    hierarchyTitle: accessRow?.hierarchyTitle || (isRoot ? 'Owner / Super Admin' : ''),
    seniorityLevel: explicitSeniority,
    effectiveHierarchyLevel,
    canApproveChanges: isRoot || userRow.role === 'admin' || Boolean(accessRow?.canApproveChanges) || Boolean(effective.approve_governance_requests),
    isEmployeeActive: accessRow ? accessRow.isEmployeeActive : true,
    canReceiveRoutedTickets: accessRow ? accessRow.canReceiveRoutedTickets : userRow.role === 'admin' || userRow.role === 'support',
    permissions: effective,
  };
}

export async function hasUserRbacPermission(
  userRow: DbUserRow,
  permKey: RbacPermissionKey
): Promise<boolean> {
  if (userRow.role === 'admin' || isBootstrapAdminEmail(userRow.email)) {
    return true;
  }
  if (userRow.isSuspended) return false;
  const summary = await getRbacSessionForUser(userRow);
  return Boolean(summary.permissions[permKey]);
}

export async function listRbacRoles(): Promise<RbacRoleDto[]> {
  await ensureRbacSeeded();
  const [roleRows, userRoleRows, userRows] = await Promise.all([
    db.select().from(rbacRoles).orderBy(desc(rbacRoles.hierarchyLevel), rbacRoles.name),
    db.select().from(rbacUserRoles),
    db.select({ id: users.id, role: users.role }).from(users),
  ]);

  const counts = new Map<string, Set<number>>();
  for (const ur of userRoleRows) {
    const set = counts.get(ur.roleSlug) || new Set<number>();
    set.add(ur.userId);
    counts.set(ur.roleSlug, set);
  }
  for (const u of userRows) {
    const set = counts.get(u.role) || new Set<number>();
    set.add(u.id);
    counts.set(u.role, set);
  }

  return roleRows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    description: r.description,
    isSystem: r.isSystem,
    hierarchyLevel: r.hierarchyLevel,
    permissions: sanitizePermissionsInput(r.permissionsJson),
    isActive: r.isActive,
    assignedUserCount: counts.get(r.slug)?.size || 0,
    createdByEmail: r.createdByEmail,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function createRbacRole(params: {
  slug?: string;
  name: string;
  description?: string;
  hierarchyLevel?: number;
  permissions?: Record<string, unknown>;
  actorUserId?: number;
  actorEmail: string;
}): Promise<RbacRoleDto> {
  await ensureRbacSeeded();
  const slug = normalizeRoleSlug(params.slug || params.name);
  if (!slug || slug.length < 2) {
    throw new Error('Role slug must contain at least 2 alphanumeric characters.');
  }
  const [existing] = await db.select().from(rbacRoles).where(eq(rbacRoles.slug, slug)).limit(1);
  if (existing) {
    throw new Error(`Role "${slug}" already exists.`);
  }

  const perms = sanitizePermissionsInput(params.permissions);
  const [created] = await db
    .insert(rbacRoles)
    .values({
      slug,
      name: params.name.trim().slice(0, 80),
      description: (params.description || '').trim().slice(0, 300),
      isSystem: false,
      hierarchyLevel: Math.max(1, Math.min(99, Number(params.hierarchyLevel || 40))),
      permissionsJson: perms,
      isActive: true,
      createdByEmail: params.actorEmail,
    })
    .returning();

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'rbac_role_created',
    target: created.slug,
    details: `Created RBAC role "${created.name}" (${created.slug})`,
  });

  return {
    id: created.id,
    slug: created.slug,
    name: created.name,
    description: created.description,
    isSystem: created.isSystem,
    hierarchyLevel: created.hierarchyLevel,
    permissions: sanitizePermissionsInput(created.permissionsJson),
    isActive: created.isActive,
    assignedUserCount: 0,
    createdByEmail: created.createdByEmail,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function updateRbacRole(params: {
  slug: string;
  name?: string;
  description?: string;
  hierarchyLevel?: number;
  isActive?: boolean;
  permissions?: Record<string, unknown>;
  actorUserId?: number;
  actorEmail: string;
}): Promise<RbacRoleDto | null> {
  await ensureRbacSeeded();
  const slug = normalizeRoleSlug(params.slug);
  const [existing] = await db.select().from(rbacRoles).where(eq(rbacRoles.slug, slug)).limit(1);
  if (!existing) return null;

  if (existing.slug === 'admin') {
    throw new Error('The root Administrator role permissions cannot be restricted.');
  }

  const patch: Partial<typeof rbacRoles.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (params.name !== undefined && params.name.trim()) {
    patch.name = params.name.trim().slice(0, 80);
  }
  if (params.description !== undefined) {
    patch.description = params.description.trim().slice(0, 300);
  }
  if (params.hierarchyLevel !== undefined) {
    patch.hierarchyLevel = Math.max(1, Math.min(99, Number(params.hierarchyLevel)));
  }
  if (typeof params.isActive === 'boolean' && !existing.isSystem) {
    patch.isActive = params.isActive;
  }
  if (params.permissions !== undefined) {
    patch.permissionsJson = sanitizePermissionsInput(params.permissions);
  }

  const [updated] = await db
    .update(rbacRoles)
    .set(patch)
    .where(eq(rbacRoles.id, existing.id))
    .returning();

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'rbac_role_updated',
    target: updated.slug,
    details: `Updated RBAC permissions/settings for role "${updated.name}"`,
  });

  return {
    id: updated.id,
    slug: updated.slug,
    name: updated.name,
    description: updated.description,
    isSystem: updated.isSystem,
    hierarchyLevel: updated.hierarchyLevel,
    permissions: sanitizePermissionsInput(updated.permissionsJson),
    isActive: updated.isActive,
    createdByEmail: updated.createdByEmail,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function deleteRbacRole(params: {
  slug: string;
  actorUserId?: number;
  actorEmail: string;
}): Promise<{ ok: boolean; error?: string }> {
  await ensureRbacSeeded();
  const slug = normalizeRoleSlug(params.slug);
  const [existing] = await db.select().from(rbacRoles).where(eq(rbacRoles.slug, slug)).limit(1);
  if (!existing) return { ok: false, error: 'Role not found.' };
  if (existing.isSystem) {
    return { ok: false, error: 'System baseline roles cannot be deleted.' };
  }

  await db.delete(rbacUserRoles).where(eq(rbacUserRoles.roleSlug, slug));
  await db.delete(rbacRoles).where(eq(rbacRoles.id, existing.id));

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'rbac_role_deleted',
    target: slug,
    details: `Deleted custom RBAC role "${existing.name}"`,
  });

  return { ok: true };
}

export async function listEmployeeAccessDirectory(): Promise<{
  roles: RbacRoleDto[];
  employees: RbacEmployeeAccessRecordDto[];
  departments: Array<{ slug: string; name: string }>;
  auditLogs: RbacAuditEntryDto[];
}> {
  await ensureRbacSeeded();
  const [roles, userRows, hrRows, userRoleRows, accessRows, deptRows, rbacDeptRows, auditRows] =
    await Promise.all([
      listRbacRoles(),
      db.select().from(users).orderBy(users.email),
      db.select().from(hrEmployees),
      db.select().from(rbacUserRoles),
      db.select().from(rbacEmployeeAccess),
      db.select().from(supportDepartments).orderBy(supportDepartments.sortOrder),
      db.select().from(rbacDepartments).orderBy(rbacDepartments.sortOrder, rbacDepartments.name),
      db.select().from(adminAuditLogs).orderBy(desc(adminAuditLogs.createdAt)).limit(60),
    ]);

  const roleBySlug = new Map(roles.map((r) => [r.slug, r]));
  const hrByUserId = new Map<number, typeof hrEmployees.$inferSelect>();
  const hrByEmail = new Map<string, typeof hrEmployees.$inferSelect>();
  for (const hr of hrRows) {
    if (hr.userId) hrByUserId.set(hr.userId, hr);
    hrByEmail.set(hr.email.toLowerCase(), hr);
  }
  const accessByUserId = new Map(accessRows.map((a) => [a.userId, a]));

  const rolesByUser = new Map<number, Array<typeof rbacUserRoles.$inferSelect>>();
  for (const ur of userRoleRows) {
    const arr = rolesByUser.get(ur.userId) || [];
    arr.push(ur);
    rolesByUser.set(ur.userId, arr);
  }

  const employees: RbacEmployeeAccessRecordDto[] = userRows.map((u) => {
    const hr = hrByUserId.get(u.id) || hrByEmail.get(u.email.toLowerCase()) || null;
    const access = accessByUserId.get(u.id) || null;
    const explicitRoles = rolesByUser.get(u.id) || [];
    const isRoot = isBootstrapAdminEmail(u.email);

    const assignedMap = new Map<
      string,
      { roleSlug: string; roleName: string; isPrimary: boolean; assignedByEmail: string; notes: string }
    >();

    if (u.role && roleBySlug.has(u.role)) {
      assignedMap.set(u.role, {
        roleSlug: u.role,
        roleName: roleBySlug.get(u.role)!.name,
        isPrimary: explicitRoles.length === 0,
        assignedByEmail: 'system',
        notes: 'Base account role',
      });
    }
    for (const er of explicitRoles) {
      const def = roleBySlug.get(er.roleSlug);
      assignedMap.set(er.roleSlug, {
        roleSlug: er.roleSlug,
        roleName: def?.name || er.roleSlug,
        isPrimary: er.isPrimary,
        assignedByEmail: er.assignedByEmail,
        notes: er.notes,
      });
    }
    if (isRoot && !assignedMap.has('admin')) {
      assignedMap.set('admin', {
        roleSlug: 'admin',
        roleName: 'Platform Administrator',
        isPrimary: true,
        assignedByEmail: 'bootstrap',
        notes: 'Root bootstrap administrator',
      });
    }

    const assignedRoles = Array.from(assignedMap.values());
    const rolePerms = assignedRoles
      .map((ar) => roleBySlug.get(ar.roleSlug))
      .filter((r): r is RbacRoleDto => Boolean(r && r.isActive))
      .map((r) => r.permissions as Record<string, boolean>);

    const directPermissions = sanitizeDirectOverridesInput(access?.directPermissionsJson);
    const effectivePermissions = resolveEffectiveRbacPermissions({
      baseRole: u.role,
      isBootstrapAdmin: isRoot,
      isSuspended: Boolean(u.isSuspended),
      isEmployeeActive: access ? access.isEmployeeActive : true,
      rolesPermissions: rolePerms,
      directPermissions,
    });

    const maxRoleLevel = assignedRoles.reduce((acc, ar) => {
      const def = roleBySlug.get(ar.roleSlug);
      return Math.max(acc, def?.isActive ? Number(def.hierarchyLevel || 0) : 0);
    }, 10);
    const seniorityLevel = isRoot
      ? 100
      : Number(access?.seniorityLevel ?? (u.role === 'admin' ? 100 : u.role === 'support' ? 50 : 20));
    const effectiveHierarchyLevel = isRoot ? 100 : Math.max(maxRoleLevel, seniorityLevel);

    return {
      userId: u.id,
      email: u.email,
      displayName: u.displayName || hr?.fullName || null,
      baseRole: u.role,
      isUserSuspended: Boolean(u.isSuspended),
      hrEmployeeId: hr?.id ?? null,
      employeeCode: hr?.employeeCode ?? null,
      jobTitle: hr?.jobTitle ?? null,
      departmentSlug: access?.departmentSlug || (u.role === 'admin' ? 'executive' : 'general_support'),
      departmentName:
        access?.departmentName ||
        hr?.department ||
        (u.role === 'admin' ? 'Executive & Admin' : 'General Support'),
      hierarchyTitle: access?.hierarchyTitle || (isRoot ? 'Owner / Super Admin' : hr?.jobTitle || ''),
      seniorityLevel,
      effectiveHierarchyLevel,
      reportsToUserId: access?.reportsToUserId ?? null,
      canApproveChanges:
        isRoot ||
        u.role === 'admin' ||
        Boolean(access?.canApproveChanges) ||
        Boolean(effectivePermissions.approve_governance_requests),
      isEmployeeActive: access ? access.isEmployeeActive : true,
      canReceiveRoutedTickets: access
        ? access.canReceiveRoutedTickets
        : u.role === 'admin' || u.role === 'support',
      maxConcurrentTickets: access?.maxConcurrentTickets ?? 15,
      assignedRoles,
      directPermissions,
      effectivePermissions,
      accessNotes: access?.accessNotes || '',
      updatedAt: access ? access.updatedAt.toISOString() : null,
    };
  });

  const rbacAudits = auditRows
    .filter(
      (a) =>
        a.action.startsWith('rbac_') ||
        a.action.startsWith('governance_') ||
        a.action.startsWith('kill_switch') ||
        a.action === 'role_permission_updated'
    )
    .map((a) => ({
      id: a.id,
      actorEmail: a.actorEmail,
      action: a.action,
      target: a.target,
      details: a.details,
      createdAt: a.createdAt.toISOString(),
    }));

  const mergedDeptMap = new Map<string, { slug: string; name: string }>();
  for (const d of rbacDeptRows) {
    if (d.isActive) mergedDeptMap.set(d.slug, { slug: d.slug, name: d.name });
  }
  for (const d of deptRows) {
    if (!mergedDeptMap.has(d.slug)) mergedDeptMap.set(d.slug, { slug: d.slug, name: d.name });
  }

  const departments =
    mergedDeptMap.size > 0
      ? Array.from(mergedDeptMap.values())
      : [
          { slug: 'executive', name: 'Executive & Admin' },
          { slug: 'security_risk', name: 'Security & Risk' },
          { slug: 'quant_research', name: 'Quant Research & Signals' },
          { slug: 'operations', name: 'Platform Operations' },
          { slug: 'engineering', name: 'Engineering & Infra' },
          { slug: 'marketing_growth', name: 'Marketing & Growth' },
          { slug: 'general_support', name: 'General Support' },
        ];

  return {
    roles,
    employees,
    departments,
    auditLogs: rbacAudits,
  };
}

export async function updateEmployeeAccessAndRoles(params: {
  targetUserId: number;
  roleSlugs?: string[];
  primaryRoleSlug?: string;
  departmentSlug?: string;
  departmentName?: string;
  hierarchyTitle?: string;
  seniorityLevel?: number;
  reportsToUserId?: number | null;
  canApproveChanges?: boolean;
  isEmployeeActive?: boolean;
  canReceiveRoutedTickets?: boolean;
  maxConcurrentTickets?: number;
  directPermissions?: Record<string, unknown>;
  accessNotes?: string;
  actorUserId?: number;
  actorEmail: string;
}): Promise<{ ok: boolean; error?: string }> {
  await ensureRbacSeeded();
  const [targetUser] = await db.select().from(users).where(eq(users.id, params.targetUserId)).limit(1);
  if (!targetUser) return { ok: false, error: 'User account not found.' };

  const isRoot = isBootstrapAdminEmail(targetUser.email);
  if (isRoot && params.isEmployeeActive === false) {
    return { ok: false, error: 'Root bootstrap administrator cannot be deactivated.' };
  }

  if (Array.isArray(params.roleSlugs)) {
    const validRoles = await db.select().from(rbacRoles);
    const validSlugSet = new Set(validRoles.map((r) => r.slug));
    const cleaned = Array.from(
      new Set(params.roleSlugs.map((s) => normalizeRoleSlug(s)).filter((s) => validSlugSet.has(s)))
    );

    if (isRoot && !cleaned.includes('admin')) {
      cleaned.unshift('admin');
    }

    await db.delete(rbacUserRoles).where(eq(rbacUserRoles.userId, targetUser.id));
    if (cleaned.length > 0) {
      const primary =
        params.primaryRoleSlug && cleaned.includes(normalizeRoleSlug(params.primaryRoleSlug))
          ? normalizeRoleSlug(params.primaryRoleSlug)
          : cleaned[0];
      await db.insert(rbacUserRoles).values(
        cleaned.map((slug) => ({
          userId: targetUser.id,
          roleSlug: slug,
          isPrimary: slug === primary,
          assignedByEmail: params.actorEmail,
          notes: '',
        }))
      );

      // Keep users.role aligned cleanly for core roles or elevate custom staff role to 'support'
      if (!isRoot) {
        const nextCoreRole = cleaned.includes('admin')
          ? 'admin'
          : cleaned.includes('support') ||
            cleaned.some((s) => !['member', 'apptester'].includes(s))
          ? 'support'
          : cleaned.includes('apptester')
          ? 'apptester'
          : 'member';
        await db.update(users).set({ role: nextCoreRole }).where(eq(users.id, targetUser.id));
      }
    } else if (!isRoot) {
      await db.update(users).set({ role: 'member' }).where(eq(users.id, targetUser.id));
    }
  }

  const [existingAccess] = await db
    .select()
    .from(rbacEmployeeAccess)
    .where(eq(rbacEmployeeAccess.userId, targetUser.id))
    .limit(1);

  const deptSlug = params.departmentSlug
    ? normalizeRoleSlug(params.departmentSlug)
    : existingAccess?.departmentSlug || 'general_support';

  let deptName = params.departmentName?.trim() || existingAccess?.departmentName || 'General Support';
  if (params.departmentSlug && !params.departmentName) {
    const [rbacDeptRow] = await db
      .select()
      .from(rbacDepartments)
      .where(eq(rbacDepartments.slug, deptSlug))
      .limit(1);
    if (rbacDeptRow) {
      deptName = rbacDeptRow.name;
    } else {
      const [deptRow] = await db
        .select()
        .from(supportDepartments)
        .where(eq(supportDepartments.slug, deptSlug))
        .limit(1);
      if (deptRow) deptName = deptRow.name;
    }
  }

  const nextHierarchyTitle =
    params.hierarchyTitle !== undefined
      ? params.hierarchyTitle.trim().slice(0, 80)
      : existingAccess?.hierarchyTitle ?? '';

  const nextSeniorityLevel =
    params.seniorityLevel !== undefined && Number.isFinite(Number(params.seniorityLevel))
      ? Math.max(10, Math.min(100, Math.round(Number(params.seniorityLevel))))
      : existingAccess?.seniorityLevel ?? 30;

  let nextReportsTo =
    params.reportsToUserId !== undefined ? params.reportsToUserId : existingAccess?.reportsToUserId ?? null;
  if (nextReportsTo === targetUser.id) {
    return { ok: false, error: 'An employee cannot report directly to themselves.' };
  }
  if (nextReportsTo !== null && (!Number.isFinite(nextReportsTo) || nextReportsTo <= 0)) {
    nextReportsTo = null;
  }

  const nextCanApprove =
    typeof params.canApproveChanges === 'boolean'
      ? params.canApproveChanges
      : existingAccess?.canApproveChanges ?? false;

  const nextDirect =
    params.directPermissions !== undefined
      ? sanitizeDirectOverridesInput(params.directPermissions)
      : existingAccess?.directPermissionsJson || {};

  const nextActive =
    typeof params.isEmployeeActive === 'boolean'
      ? isRoot
        ? true
        : params.isEmployeeActive
      : existingAccess?.isEmployeeActive ?? true;

  const nextCanRoute =
    typeof params.canReceiveRoutedTickets === 'boolean'
      ? params.canReceiveRoutedTickets
      : existingAccess?.canReceiveRoutedTickets ?? true;

  const nextMaxTickets =
    params.maxConcurrentTickets !== undefined
      ? Math.max(1, Math.min(200, Number(params.maxConcurrentTickets) || 15))
      : existingAccess?.maxConcurrentTickets ?? 15;

  const nextNotes =
    params.accessNotes !== undefined
      ? params.accessNotes.trim().slice(0, 500)
      : existingAccess?.accessNotes ?? '';

  if (existingAccess) {
    await db
      .update(rbacEmployeeAccess)
      .set({
        departmentSlug: deptSlug,
        departmentName: deptName,
        hierarchyTitle: nextHierarchyTitle,
        seniorityLevel: isRoot ? 100 : nextSeniorityLevel,
        reportsToUserId: isRoot ? null : nextReportsTo,
        canApproveChanges: isRoot ? true : nextCanApprove,
        isEmployeeActive: nextActive,
        canReceiveRoutedTickets: nextCanRoute,
        maxConcurrentTickets: nextMaxTickets,
        directPermissionsJson: nextDirect,
        accessNotes: nextNotes,
        updatedByEmail: params.actorEmail,
        updatedAt: new Date(),
      })
      .where(eq(rbacEmployeeAccess.id, existingAccess.id));
  } else {
    await db.insert(rbacEmployeeAccess).values({
      userId: targetUser.id,
      departmentSlug: deptSlug,
      departmentName: deptName,
      hierarchyTitle: nextHierarchyTitle,
      seniorityLevel: isRoot ? 100 : nextSeniorityLevel,
      reportsToUserId: isRoot ? null : nextReportsTo,
      canApproveChanges: isRoot ? true : nextCanApprove,
      isEmployeeActive: nextActive,
      canReceiveRoutedTickets: nextCanRoute,
      maxConcurrentTickets: nextMaxTickets,
      directPermissionsJson: nextDirect,
      accessNotes: nextNotes,
      updatedByEmail: params.actorEmail,
    });
  }

  await recordAdminAuditLog({
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    action: 'rbac_employee_access_updated',
    target: targetUser.email,
    details: `Updated RBAC roles (${(params.roleSlugs || []).join(', ') || 'unchanged'}), dept=${deptSlug}, level=L${nextSeniorityLevel}, approver=${nextCanApprove}, active=${nextActive}`,
  });

  return { ok: true };
}
