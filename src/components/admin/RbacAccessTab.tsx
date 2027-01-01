import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useAccessControl } from '../../context/AccessControlContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import { formatTimestamp } from '../../utils/format.ts';
import {
  ALL_RBAC_PERMISSION_KEYS,
  RBAC_PERMISSION_DEFINITIONS,
  RbacAuditEntryDto,
  RbacEmployeeAccessRecordDto,
  RbacPermissionKey,
  RbacRoleDto,
  emptyRbacPermissionMap,
  resolveEffectiveRbacPermissions,
} from '../../types/rbac.ts';
import { SENIORITY_LADDER } from '../../types/governance.ts';
import { RbacDepartmentsHierarchyPanel } from './RbacDepartmentsHierarchyPanel.tsx';

const PERMISSION_CATEGORIES = Array.from(
  new Set(RBAC_PERMISSION_DEFINITIONS.map((d) => d.category))
);

export const RbacAccessTab: React.FC = () => {
  const { getToken } = useAuth();
  const { hasRbacPermission, refreshAccess } = useAccessControl();

  const canManageRoles = hasRbacPermission('manage_rbac');
  const canManageEmployees = hasRbacPermission('manage_employee_access');

  const [roles, setRoles] = useState<RbacRoleDto[]>([]);
  const [employees, setEmployees] = useState<RbacEmployeeAccessRecordDto[]>([]);
  const [departments, setDepartments] = useState<Array<{ slug: string; name: string }>>([]);
  const [auditLogs, setAuditLogs] = useState<RbacAuditEntryDto[]>([]);

  const [subTab, setSubTab] = useState<'roles' | 'employees' | 'departments' | 'audit'>('roles');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Role Editor state
  const [selectedRoleSlug, setSelectedRoleSlug] = useState<string>('university_partner_lead');
  const [creatingRole, setCreatingRole] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleSlug, setNewRoleSlug] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [newRoleLevel, setNewRoleLevel] = useState(50);
  const [roleDraftName, setRoleDraftName] = useState('');
  const [roleDraftDesc, setRoleDraftDesc] = useState('');
  const [roleDraftLevel, setRoleDraftLevel] = useState(40);
  const [roleDraftActive, setRoleDraftActive] = useState(true);
  const [roleDraftPerms, setRoleDraftPerms] = useState<Record<RbacPermissionKey, boolean>>(() =>
    emptyRbacPermissionMap(false)
  );

  // Employee Access Editor state
  const [empQuery, setEmpQuery] = useState('');
  const [empFilter, setEmpFilter] = useState<'all' | 'staff' | 'members'>('all');
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [draftRoleSlugs, setDraftRoleSlugs] = useState<string[]>([]);
  const [draftPrimaryRole, setDraftPrimaryRole] = useState<string>('member');
  const [draftDeptSlug, setDraftDeptSlug] = useState<string>('general_support');
  const [draftEmpActive, setDraftEmpActive] = useState(true);
  const [draftCanRoute, setDraftCanRoute] = useState(true);
  const [draftMaxTickets, setDraftMaxTickets] = useState(15);
  const [draftDirectPerms, setDraftDirectPerms] = useState<Partial<Record<RbacPermissionKey, boolean>>>({});
  const [draftAccessNotes, setDraftAccessNotes] = useState('');
  const [draftHierarchyTitle, setDraftHierarchyTitle] = useState('');
  const [draftSeniorityLevel, setDraftSeniorityLevel] = useState(40);
  const [draftReportsToUserId, setDraftReportsToUserId] = useState<string>('');
  const [draftCanApprove, setDraftCanApprove] = useState(false);

  const selectedRoleSlugRef = useRef(selectedRoleSlug);
  const selectedUserIdRef = useRef(selectedUserId);
  useEffect(() => {
    selectedRoleSlugRef.current = selectedRoleSlug;
  }, [selectedRoleSlug]);
  useEffect(() => {
    selectedUserIdRef.current = selectedUserId;
  }, [selectedUserId]);

  const syncRoleEditor = useCallback((r: RbacRoleDto | undefined) => {
    if (!r) return;
    setRoleDraftName(r.name);
    setRoleDraftDesc(r.description);
    setRoleDraftLevel(r.hierarchyLevel);
    setRoleDraftActive(r.isActive);
    setRoleDraftPerms({ ...emptyRbacPermissionMap(false), ...r.permissions });
  }, []);

  const syncEmployeeEditor = useCallback((emp: RbacEmployeeAccessRecordDto | undefined) => {
    if (!emp) return;
    const slugs = emp.assignedRoles.map((r) => r.roleSlug);
    const primary = emp.assignedRoles.find((r) => r.isPrimary)?.roleSlug || slugs[0] || emp.baseRole;
    setDraftRoleSlugs(slugs);
    setDraftPrimaryRole(primary);
    setDraftDeptSlug(emp.departmentSlug || 'general_support');
    setDraftEmpActive(emp.isEmployeeActive);
    setDraftCanRoute(emp.canReceiveRoutedTickets);
    setDraftMaxTickets(emp.maxConcurrentTickets || 15);
    setDraftDirectPerms({ ...(emp.directPermissions || {}) });
    setDraftAccessNotes(emp.accessNotes || '');
    setDraftHierarchyTitle(emp.hierarchyTitle || emp.jobTitle || '');
    setDraftSeniorityLevel(emp.seniorityLevel ?? (emp.baseRole === 'admin' ? 100 : emp.baseRole === 'support' ? 55 : 10));
    setDraftReportsToUserId(emp.reportsToUserId ? String(emp.reportsToUserId) : '');
    setDraftCanApprove(Boolean(emp.canApproveChanges));
  }, []);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/rbac/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Failed to load RBAC directory (${res.status})`);
      const nextRoles = (json.roles || []) as RbacRoleDto[];
      const nextEmps = (json.employees || []) as RbacEmployeeAccessRecordDto[];
      setRoles(nextRoles);
      setEmployees(nextEmps);
      setDepartments(json.departments || []);
      setAuditLogs(json.auditLogs || []);

      const targetRole =
        nextRoles.find((r) => r.slug === selectedRoleSlugRef.current) || nextRoles[0];
      if (targetRole) {
        setSelectedRoleSlug(targetRole.slug);
        syncRoleEditor(targetRole);
      }

      const targetEmp =
        nextEmps.find((e) => e.userId === selectedUserIdRef.current) || nextEmps[0];
      if (targetEmp) {
        setSelectedUserId(targetEmp.userId);
        syncEmployeeEditor(targetEmp);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load RBAC workspace.');
    } finally {
      setLoading(false);
    }
  }, [getToken, syncEmployeeEditor, syncRoleEditor]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const selectedRole = useMemo(
    () => roles.find((r) => r.slug === selectedRoleSlug) || null,
    [roles, selectedRoleSlug]
  );

  const filteredEmployees = useMemo(() => {
    const q = empQuery.trim().toLowerCase();
    return employees.filter((e) => {
      if (empFilter === 'staff') {
        const isStaff = e.baseRole === 'admin' || e.baseRole === 'support' || Boolean(e.hrEmployeeId);
        if (!isStaff) return false;
      } else if (empFilter === 'members') {
        if (e.baseRole === 'admin' || e.baseRole === 'support' || Boolean(e.hrEmployeeId)) return false;
      }
      if (!q) return true;
      return (
        e.email.toLowerCase().includes(q) ||
        (e.displayName || '').toLowerCase().includes(q) ||
        (e.jobTitle || '').toLowerCase().includes(q) ||
        e.departmentName.toLowerCase().includes(q) ||
        e.assignedRoles.some((r) => r.roleName.toLowerCase().includes(q))
      );
    });
  }, [employees, empFilter, empQuery]);

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.userId === selectedUserId) || null,
    [employees, selectedUserId]
  );

  const previewEffectivePerms = useMemo(() => {
    if (!selectedEmployee) return emptyRbacPermissionMap(false);
    const activeRolePerms = roles
      .filter((r) => r.isActive && draftRoleSlugs.includes(r.slug))
      .map((r) => r.permissions as Record<string, boolean>);
    return resolveEffectiveRbacPermissions({
      baseRole: selectedEmployee.baseRole,
      isBootstrapAdmin: selectedEmployee.baseRole === 'admin',
      isSuspended: selectedEmployee.isUserSuspended,
      isEmployeeActive: draftEmpActive,
      rolesPermissions: activeRolePerms,
      directPermissions: draftDirectPerms,
    });
  }, [draftDirectPerms, draftEmpActive, draftRoleSlugs, roles, selectedEmployee]);

  const handleSelectRole = (r: RbacRoleDto) => {
    setCreatingRole(false);
    setSelectedRoleSlug(r.slug);
    syncRoleEditor(r);
  };

  const handleSelectEmployee = (e: RbacEmployeeAccessRecordDto) => {
    setSelectedUserId(e.userId);
    syncEmployeeEditor(e);
  };

  const handleCreateRole = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!newRoleName.trim()) return;
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/rbac/roles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: newRoleName.trim(),
          slug: newRoleSlug.trim() || undefined,
          description: newRoleDesc.trim(),
          hierarchyLevel: newRoleLevel,
          permissions: emptyRbacPermissionMap(false),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to create role');
      setCreatingRole(false);
      setNewRoleName('');
      setNewRoleSlug('');
      setNewRoleDesc('');
      setSelectedRoleSlug(json.role.slug);
      setNotice(`Created custom role "${json.role.name}". Configure its permissions below.`);
      await loadDirectory();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create role.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRole = async () => {
    if (!selectedRole || selectedRole.slug === 'admin') return;
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/rbac/roles/${selectedRole.slug}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: roleDraftName,
          description: roleDraftDesc,
          hierarchyLevel: roleDraftLevel,
          isActive: roleDraftActive,
          permissions: roleDraftPerms,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to save role');
      setNotice(`Updated permissions for role "${json.role.name}".`);
      await Promise.all([loadDirectory(), refreshAccess()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update role.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRole = async (slug: string) => {
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/rbac/roles/${slug}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to delete role');
      setSelectedRoleSlug('support');
      setNotice(`Deleted custom role "${slug}".`);
      await loadDirectory();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete role.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEmployeeAccess = async () => {
    if (!selectedEmployee) return;
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const dept = departments.find((d) => d.slug === draftDeptSlug);
      const token = await getToken();
      const res = await siteFetch(`/api/rbac/employees/${selectedEmployee.userId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          roleSlugs: draftRoleSlugs,
          primaryRoleSlug: draftPrimaryRole,
          departmentSlug: draftDeptSlug,
          departmentName: dept?.name || draftDeptSlug,
          isEmployeeActive: draftEmpActive,
          canReceiveRoutedTickets: draftCanRoute,
          maxConcurrentTickets: draftMaxTickets,
          directPermissions: draftDirectPerms,
          accessNotes: draftAccessNotes,
          hierarchyTitle: draftHierarchyTitle.trim(),
          seniorityLevel: Number(draftSeniorityLevel),
          reportsToUserId: draftReportsToUserId ? Number(draftReportsToUserId) : null,
          canApproveChanges: draftCanApprove,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to update employee access');
      setNotice(`Saved RBAC roles, hierarchy & department access for ${selectedEmployee.email}.`);
      await Promise.all([loadDirectory(), refreshAccess()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update employee access.');
    } finally {
      setBusy(false);
    }
  };

  const toggleRoleAssignment = (slug: string) => {
    setDraftRoleSlugs((prev) => {
      const exists = prev.includes(slug);
      const next = exists ? prev.filter((s) => s !== slug) : [...prev, slug];
      if (!next.includes(draftPrimaryRole)) {
        setDraftPrimaryRole(next[0] || 'member');
      }
      return next;
    });
  };

  const cycleDirectOverride = (key: RbacPermissionKey) => {
    setDraftDirectPerms((prev) => {
      const next = { ...prev };
      const cur = next[key];
      if (cur === undefined) next[key] = true;
      else if (cur === true) next[key] = false;
      else delete next[key];
      return next;
    });
  };

  const activeCustomRolesCount = roles.filter((r) => !r.isSystem).length;
  const activeEmployeesCount = employees.filter(
    (e) => e.isEmployeeActive && (e.baseRole === 'admin' || e.baseRole === 'support' || e.hrEmployeeId)
  ).length;

  return (
    <div className="space-y-6">
      {/* Header & Summary */}
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-sky-500 dark:text-sky-400" />
              Employee RBAC &amp; Department Access Control
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Create custom staff roles, assign granular permissions across CRM, Support, Billing, and Operations, and bind employees to routed departments.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadDirectory}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#080C14]">
            <div className="text-[11px] font-mono uppercase text-slate-500">Total Roles</div>
            <div className="text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-slate-50 mt-0.5">
              {roles.length} <span className="text-xs font-normal text-slate-500">({activeCustomRolesCount} custom)</span>
            </div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#080C14]">
            <div className="text-[11px] font-mono uppercase text-slate-500">Active Staff</div>
            <div className="text-lg font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
              {activeEmployeesCount}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#080C14]">
            <div className="text-[11px] font-mono uppercase text-slate-500">Routed Agents</div>
            <div className="text-lg font-mono font-bold tabular-nums text-sky-600 dark:text-sky-400 mt-0.5">
              {employees.filter((e) => e.isEmployeeActive && e.canReceiveRoutedTickets).length}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#080C14]">
            <div className="text-[11px] font-mono uppercase text-slate-500">Permission Keys</div>
            <div className="text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-slate-50 mt-0.5">
              {ALL_RBAC_PERMISSION_KEYS.length}
            </div>
          </div>
        </div>

        {/* Sub-Navigation */}
        <div className="inline-flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08] text-xs">
          {(
            [
              { id: 'roles', label: 'Roles & Permission Matrix', icon: KeyRound },
              { id: 'employees', label: 'Employee Assignments & Access', icon: Users },
              { id: 'departments', label: 'Departments & Hierarchy', icon: Building2 },
              { id: 'audit', label: `RBAC Audit Trail (${auditLogs.length})`, icon: Lock },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                  subTab === t.id
                    ? 'bg-white dark:bg-[#141E30] text-sky-600 dark:text-sky-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </section>

      {notice && (
        <div className="px-4 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-200">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="px-4 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* TAB 1: ROLES & PERMISSION MATRIX */}
      {subTab === 'roles' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-4 p-4 rounded-xl qb-panel space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Defined Roles
              </h4>
              {canManageRoles && (
                <button
                  type="button"
                  onClick={() => setCreatingRole((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Role
                </button>
              )}
            </div>

            {creatingRole && canManageRoles && (
              <form
                onSubmit={handleCreateRole}
                className="p-3 rounded-lg border border-sky-500/35 bg-sky-500/5 space-y-2 text-xs"
              >
                <input
                  type="text"
                  required
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  placeholder="Role Name (e.g. Regional Campus Lead)"
                  className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newRoleSlug}
                    onChange={(e) => setNewRoleSlug(e.target.value)}
                    placeholder="slug (optional)"
                    className="px-2.5 py-1.5 font-mono rounded bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={newRoleLevel}
                    onChange={(e) => setNewRoleLevel(Number(e.target.value))}
                    placeholder="Level 1-99"
                    className="px-2.5 py-1.5 font-mono rounded bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </div>
                <input
                  type="text"
                  value={newRoleDesc}
                  onChange={(e) => setNewRoleDesc(e.target.value)}
                  placeholder="Role scope description..."
                  className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCreatingRole(false)}
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-white/[0.1] text-slate-600 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-3 py-1 rounded bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400"
                  >
                    Create Role
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-1.5">
              {roles.map((r) => {
                const enabledCount = ALL_RBAC_PERMISSION_KEYS.filter((k) => r.permissions[k]).length;
                return (
                  <button
                    key={r.slug}
                    type="button"
                    onClick={() => handleSelectRole(r)}
                    className={`w-full text-left p-3 rounded-lg border transition-colors ${
                      selectedRoleSlug === r.slug
                        ? 'border-sky-500/45 bg-sky-500/10'
                        : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {r.name}
                      </span>
                      <span className="text-[10px] font-mono uppercase text-slate-500">
                        {r.isSystem ? 'SYSTEM' : 'CUSTOM'} · L{r.hierarchyLevel}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
                      <span>{r.slug}</span>
                      <span>
                        {enabledCount}/{ALL_RBAC_PERMISSION_KEYS.length} perms · {r.assignedUserCount || 0} users
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="lg:col-span-8 p-5 rounded-xl qb-panel space-y-4">
            {!selectedRole ? (
              <div className="py-12 text-center text-xs text-slate-500">
                Select a role on the left to inspect or customize permissions.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-white/[0.08] pb-4">
                  <div className="space-y-2 flex-1 min-w-[240px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        disabled={!canManageRoles || selectedRole.slug === 'admin'}
                        value={roleDraftName}
                        onChange={(e) => setRoleDraftName(e.target.value)}
                        className="px-2.5 py-1 text-sm font-bold bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-50 disabled:opacity-60"
                      />
                      <span className="text-xs font-mono text-slate-500">slug: {selectedRole.slug}</span>
                    </div>
                    <input
                      type="text"
                      disabled={!canManageRoles || selectedRole.slug === 'admin'}
                      value={roleDraftDesc}
                      onChange={(e) => setRoleDraftDesc(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-700 dark:text-slate-200 disabled:opacity-60"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!selectedRole.isSystem && canManageRoles && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDeleteRole(selectedRole.slug)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    )}
                    {canManageRoles && selectedRole.slug !== 'admin' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleSaveRole}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Save Role Permissions
                      </button>
                    )}
                  </div>
                </div>

                {selectedRole.slug === 'admin' && (
                  <div className="px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-200">
                    Platform Administrator holds immutable access to all permissions.
                  </div>
                )}

                <div className="space-y-4">
                  {PERMISSION_CATEGORIES.map((category) => {
                    const defs = RBAC_PERMISSION_DEFINITIONS.filter((d) => d.category === category);
                    return (
                      <div
                        key={category}
                        className="rounded-lg border border-slate-200 dark:border-white/[0.08] overflow-hidden"
                      >
                        <div className="px-3.5 py-2 bg-slate-50 dark:bg-[#080C14] border-b border-slate-200 dark:border-white/[0.07] flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                          <span>{category}</span>
                          {canManageRoles && selectedRole.slug !== 'admin' && (
                            <div className="flex gap-2 text-[11px] font-mono">
                              <button
                                type="button"
                                onClick={() =>
                                  setRoleDraftPerms((prev) => {
                                    const next = { ...prev };
                                    defs.forEach((d) => (next[d.key] = true));
                                    return next;
                                  })
                                }
                                className="text-sky-600 dark:text-sky-300 hover:underline"
                              >
                                Enable All
                              </button>
                              <span className="text-slate-400">/</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setRoleDraftPerms((prev) => {
                                    const next = { ...prev };
                                    defs.forEach((d) => (next[d.key] = false));
                                    return next;
                                  })
                                }
                                className="text-slate-500 hover:underline"
                              >
                                Clear
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="divide-y divide-slate-200 dark:divide-white/[0.05]">
                          {defs.map((d) => (
                            <label
                              key={d.key}
                              className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-xs cursor-pointer hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                            >
                              <div>
                                <div className="font-medium text-slate-900 dark:text-slate-100">
                                  {d.label}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {d.description}
                                </div>
                              </div>
                              <input
                                type="checkbox"
                                checked={Boolean(roleDraftPerms[d.key])}
                                disabled={!canManageRoles || selectedRole.slug === 'admin'}
                                onChange={(e) =>
                                  setRoleDraftPerms((prev) => ({
                                    ...prev,
                                    [d.key]: e.target.checked,
                                  }))
                                }
                                className="mt-1 h-4 w-4 accent-sky-500 cursor-pointer"
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: EMPLOYEE ACCESS MANAGEMENT & ROLE ASSIGNMENT */}
      {subTab === 'employees' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 rounded-xl qb-panel overflow-hidden flex flex-col max-h-[680px]">
            <div className="p-3.5 border-b border-slate-200 dark:border-white/[0.07] space-y-2.5 bg-slate-50 dark:bg-[#080C14]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={empQuery}
                  onChange={(e) => setEmpQuery(e.target.value)}
                  placeholder="Search email, name, department, role..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex gap-1.5 text-[11px]">
                {(
                  [
                    { id: 'all', label: `All Accounts (${employees.length})` },
                    { id: 'staff', label: 'Staff & HR' },
                    { id: 'members', label: 'Standard Members' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setEmpFilter(f.id)}
                    className={`px-2.5 py-1 rounded border font-medium ${
                      empFilter === f.id
                        ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                        : 'border-slate-200 dark:border-white/[0.08] text-slate-500'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-white/[0.05] overflow-y-auto flex-1">
              {filteredEmployees.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">No matching users or employees.</div>
              ) : (
                filteredEmployees.map((emp) => (
                  <button
                    key={emp.userId}
                    type="button"
                    onClick={() => handleSelectEmployee(emp)}
                    className={`w-full text-left p-3.5 transition-colors space-y-1 ${
                      selectedUserId === emp.userId
                        ? 'bg-sky-500/10'
                        : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {emp.displayName || emp.email.split('@')[0]}
                      </span>
                      <span
                        className={`text-[10px] font-mono uppercase font-semibold ${
                          emp.isEmployeeActive && !emp.isUserSuspended
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {emp.isEmployeeActive && !emp.isUserSuspended ? 'ACTIVE' : 'RESTRICTED'}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 truncate">{emp.email}</div>
                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 gap-2">
                      <span className="truncate">
                        {emp.departmentName} · {emp.assignedRoles.map((r) => r.roleName).join(', ')}
                      </span>
                      <span className="shrink-0 flex items-center gap-1.5">
                        <span className="text-sky-600 dark:text-sky-400">
                          L{emp.effectiveHierarchyLevel ?? emp.seniorityLevel ?? 10}
                        </span>
                        {emp.canApproveChanges && (
                          <span className="text-emerald-600 dark:text-emerald-400">APR</span>
                        )}
                        {emp.employeeCode && <span>{emp.employeeCode}</span>}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </section>

          <section className="lg:col-span-7 p-5 rounded-xl qb-panel space-y-5 max-h-[680px] overflow-y-auto">
            {!selectedEmployee ? (
              <div className="py-16 text-center text-xs text-slate-500">
                Select an employee or user account on the left to manage roles, department routing, and permissions.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-white/[0.08] pb-4">
                  <div>
                    <div className="text-[11px] font-mono text-slate-500">
                      USER #{selectedEmployee.userId}
                      {selectedEmployee.employeeCode ? ` · HR ${selectedEmployee.employeeCode}` : ''}
                      {selectedEmployee.jobTitle ? ` · ${selectedEmployee.jobTitle}` : ''}
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-50 mt-0.5">
                      {selectedEmployee.displayName || selectedEmployee.email}
                    </h4>
                    <div className="text-xs font-mono text-slate-500">{selectedEmployee.email}</div>
                  </div>
                  {canManageEmployees && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleSaveEmployeeAccess}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      Save Access Policy
                    </button>
                  )}
                </div>

                {/* Department & Routing Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-mono text-slate-500 mb-1">
                      Assigned Department
                    </label>
                    <select
                      value={draftDeptSlug}
                      disabled={!canManageEmployees}
                      onChange={(e) => setDraftDeptSlug(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                    >
                      {departments.map((d) => (
                        <option key={d.slug} value={d.slug}>
                          {d.name}
                        </option>
                      ))}
                      <option value="executive">Executive &amp; HR</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-mono text-slate-500 mb-1">
                      Max Concurrent Tickets
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      disabled={!canManageEmployees}
                      value={draftMaxTickets}
                      onChange={(e) => setDraftMaxTickets(Number(e.target.value))}
                      className="w-full px-2.5 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="flex flex-col justify-end gap-2 pb-1">
                    <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        disabled={!canManageEmployees || selectedEmployee.baseRole === 'admin'}
                        checked={draftEmpActive}
                        onChange={(e) => setDraftEmpActive(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      Active Employee Access
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        disabled={!canManageEmployees}
                        checked={draftCanRoute}
                        onChange={(e) => setDraftCanRoute(e.target.checked)}
                        className="accent-sky-500"
                      />
                      Auto-Route Conversations
                    </label>
                  </div>
                </div>

                {/* Organizational Hierarchy & Senior Approval Authority */}
                <div className="p-3.5 rounded-lg border border-sky-500/25 bg-sky-500/5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-mono text-slate-500 mb-1">
                      Hierarchy Title
                    </label>
                    <input
                      type="text"
                      disabled={!canManageEmployees}
                      value={draftHierarchyTitle}
                      onChange={(e) => setDraftHierarchyTitle(e.target.value)}
                      placeholder="e.g. Ops Lead"
                      className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-mono text-slate-500 mb-1">
                      Seniority Level
                    </label>
                    <select
                      disabled={!canManageEmployees}
                      value={draftSeniorityLevel}
                      onChange={(e) => setDraftSeniorityLevel(Number(e.target.value))}
                      className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                    >
                      {SENIORITY_LADDER.map((tier) => (
                        <option key={tier.level} value={tier.level}>
                          {tier.label}
                        </option>
                      ))}
                      {!SENIORITY_LADDER.some((t) => t.level === draftSeniorityLevel) && (
                        <option value={draftSeniorityLevel}>L{draftSeniorityLevel} (Custom)</option>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-mono text-slate-500 mb-1">
                      Reports To (Manager)
                    </label>
                    <select
                      disabled={!canManageEmployees}
                      value={draftReportsToUserId}
                      onChange={(e) => setDraftReportsToUserId(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                    >
                      <option value="">None (Top of line)</option>
                      {employees
                        .filter((e) => e.userId !== selectedEmployee.userId)
                        .map((e) => (
                          <option key={e.userId} value={String(e.userId)}>
                            {e.displayName || e.email} (L{e.effectiveHierarchyLevel ?? e.seniorityLevel ?? 10})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="flex items-end pb-1.5">
                    <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        disabled={!canManageEmployees}
                        checked={draftCanApprove}
                        onChange={(e) => setDraftCanApprove(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      Can Approve Senior Requests
                    </label>
                  </div>
                </div>

                {/* Role Assignment Checkboxes */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Assigned Roles (Multi-Role Support)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {roles.map((r) => {
                      const assigned = draftRoleSlugs.includes(r.slug);
                      return (
                        <div
                          key={r.slug}
                          className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${
                            assigned
                              ? 'border-sky-500/40 bg-sky-500/10'
                              : 'border-slate-200 dark:border-white/[0.08]'
                          }`}
                        >
                          <label className="inline-flex items-center gap-2 cursor-pointer flex-1">
                            <input
                              type="checkbox"
                              disabled={!canManageEmployees}
                              checked={assigned}
                              onChange={() => toggleRoleAssignment(r.slug)}
                              className="accent-sky-500"
                            />
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {r.name}
                            </span>
                          </label>
                          {assigned && (
                            <button
                              type="button"
                              onClick={() => setDraftPrimaryRole(r.slug)}
                              className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border ${
                                draftPrimaryRole === r.slug
                                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'border-slate-300 dark:border-white/[0.1] text-slate-500'
                              }`}
                            >
                              {draftPrimaryRole === r.slug ? 'Primary' : 'Set Primary'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Direct Per-User Permission Overrides + Effective Preview */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Direct Permission Overrides &amp; Effective Matrix
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      Click badge to cycle: Inherit / Allow / Deny
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                    {RBAC_PERMISSION_DEFINITIONS.map((def) => {
                      const override = draftDirectPerms[def.key];
                      const effective = previewEffectivePerms[def.key];
                      return (
                        <button
                          key={def.key}
                          type="button"
                          disabled={!canManageEmployees || selectedEmployee.baseRole === 'admin'}
                          onClick={() => cycleDirectOverride(def.key)}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#080C14] hover:border-sky-500/40 text-left"
                        >
                          <span className="truncate text-slate-700 dark:text-slate-200">{def.label}</span>
                          <span className="flex items-center gap-1.5 font-mono shrink-0">
                            {override !== undefined && (
                              <span
                                className={
                                  override
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }
                              >
                                {override ? '+ALLOW' : '-DENY'}
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-0.5 font-semibold ${
                                effective
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-400'
                              }`}
                            >
                              {effective && <Check className="w-3 h-3" />}
                              {effective ? 'ON' : 'OFF'}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-mono text-slate-500 mb-1">
                    Access Policy Notes
                  </label>
                  <input
                    type="text"
                    disabled={!canManageEmployees}
                    value={draftAccessNotes}
                    onChange={(e) => setDraftAccessNotes(e.target.value)}
                    placeholder="Reason for role elevation, NDA clearance, or ticket routing cap..."
                    className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: DEPARTMENTS & HIERARCHY */}
      {subTab === 'departments' && (
        <RbacDepartmentsHierarchyPanel onChanged={() => void loadDirectory()} />
      )}

      {/* TAB 4: AUDIT LOG */}
      {subTab === 'audit' && (
        <section className="rounded-xl qb-panel overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#080C14] text-xs font-semibold text-slate-700 dark:text-slate-200">
            Recent RBAC Role &amp; Access Policy Changes ({auditLogs.length})
          </div>
          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.08] text-slate-500">
                  <th className="py-2.5 px-3">Timestamp</th>
                  <th className="py-2.5 px-3">Actor</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Target</th>
                  <th className="py-2.5 px-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05]">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No RBAC changes recorded yet.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((a) => (
                    <tr key={a.id} className="even:bg-slate-50/50 dark:even:bg-white/[0.02]">
                      <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">
                        {formatTimestamp(a.createdAt)}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-700 dark:text-slate-200">
                        {a.actorEmail}
                      </td>
                      <td className="py-2 px-3 font-mono text-sky-600 dark:text-sky-300">{a.action}</td>
                      <td className="py-2 px-3 font-mono text-slate-700 dark:text-slate-300">{a.target}</td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{a.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
