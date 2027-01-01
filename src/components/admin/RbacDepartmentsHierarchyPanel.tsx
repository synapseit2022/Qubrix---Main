import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  ChevronDown,
  ChevronRight,
  GitBranch,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useAccessControl } from '../../context/AccessControlContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import {
  SENIORITY_LADDER,
  getSeniorityLabel,
  type DepartmentColor,
  type GovernanceOverviewDto,
  type HierarchyStaffNodeDto,
  type RbacDepartmentDto,
} from '../../types/governance.ts';

interface RbacDepartmentsHierarchyPanelProps {
  onChanged?: () => void;
}

const COLOR_OPTIONS: Array<{
  value: DepartmentColor;
  label: string;
  dot: string;
  border: string;
  bg: string;
  text: string;
}> = [
  {
    value: 'sky',
    label: 'Sky',
    dot: 'bg-sky-400',
    border: 'border-sky-500/35',
    bg: 'bg-sky-500/10',
    text: 'text-sky-600 dark:text-sky-300',
  },
  {
    value: 'emerald',
    label: 'Emerald',
    dot: 'bg-emerald-400',
    border: 'border-emerald-500/35',
    bg: 'bg-emerald-500/10',
    text: 'text-emerald-600 dark:text-emerald-300',
  },
  {
    value: 'indigo',
    label: 'Indigo',
    dot: 'bg-indigo-400',
    border: 'border-indigo-500/35',
    bg: 'bg-indigo-500/10',
    text: 'text-indigo-600 dark:text-indigo-300',
  },
  {
    value: 'amber',
    label: 'Amber',
    dot: 'bg-amber-400',
    border: 'border-amber-500/35',
    bg: 'bg-amber-500/10',
    text: 'text-amber-600 dark:text-amber-300',
  },
  {
    value: 'rose',
    label: 'Rose',
    dot: 'bg-rose-400',
    border: 'border-rose-500/35',
    bg: 'bg-rose-500/10',
    text: 'text-rose-600 dark:text-rose-300',
  },
  {
    value: 'slate',
    label: 'Slate',
    dot: 'bg-slate-400',
    border: 'border-slate-500/35',
    bg: 'bg-slate-500/10',
    text: 'text-slate-600 dark:text-slate-300',
  },
];

function getColorTheme(color: DepartmentColor | string) {
  return COLOR_OPTIONS.find((c) => c.value === color) || COLOR_OPTIONS[0];
}

function collectDescendantIds(deptId: number, all: RbacDepartmentDto[]): Set<number> {
  const blocked = new Set<number>([deptId]);
  let added = true;
  while (added) {
    added = false;
    for (const d of all) {
      if (d.parentDepartmentId !== null && blocked.has(d.parentDepartmentId) && !blocked.has(d.id)) {
        blocked.add(d.id);
        added = true;
      }
    }
  }
  return blocked;
}

export const RbacDepartmentsHierarchyPanel: React.FC<RbacDepartmentsHierarchyPanelProps> = ({
  onChanged,
}) => {
  const { getToken } = useAuth();
  const { hasRbacPermission, refreshAccess } = useAccessControl();

  const canManageDepartments =
    hasRbacPermission('manage_departments') || hasRbacPermission('manage_rbac');

  const [overview, setOverview] = useState<GovernanceOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [collapsedDeptIds, setCollapsedDeptIds] = useState<Set<number>>(new Set());
  const [expandedDeptMembers, setExpandedDeptMembers] = useState<Set<number>>(new Set());

  // Create / Edit Department modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDeptId, setEditingDeptId] = useState<number | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftCode, setDraftCode] = useState('');
  const [draftSlug, setDraftSlug] = useState('');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftColor, setDraftColor] = useState<DepartmentColor>('sky');
  const [draftParentId, setDraftParentId] = useState<string>('');
  const [draftHeadUserId, setDraftHeadUserId] = useState<string>('');
  const [draftMinApprovalLevel, setDraftMinApprovalLevel] = useState<number>(70);
  const [draftRequiresSenior, setDraftRequiresSenior] = useState<boolean>(true);
  const [draftIsActive, setDraftIsActive] = useState<boolean>(true);
  const [draftSortOrder, setDraftSortOrder] = useState<number>(50);
  const [draftReason, setDraftReason] = useState('');

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<RbacDepartmentDto | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/governance/overview', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setOverview(json as GovernanceOverviewDto);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load departments and hierarchy.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const departments = overview?.departments ?? [];
  const staffHierarchy = overview?.staffHierarchy ?? [];
  const pendingApprovalCount = overview?.pendingApprovalCount ?? 0;

  const childrenByParent = useMemo(() => {
    const map = new Map<number | null, RbacDepartmentDto[]>();
    for (const d of departments) {
      const key = d.parentDepartmentId ?? null;
      const list = map.get(key) || [];
      list.push(d);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    }
    return map;
  }, [departments]);

  const rootDepartments = useMemo(() => {
    const allIds = new Set(departments.map((d) => d.id));
    return departments
      .filter((d) => d.parentDepartmentId === null || !allIds.has(d.parentDepartmentId))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  }, [departments]);

  const staffByDept = useMemo(() => {
    const map = new Map<string, HierarchyStaffNodeDto[]>();
    for (const s of staffHierarchy) {
      const list = map.get(s.departmentSlug) || [];
      list.push(s);
      map.set(s.departmentSlug, list);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) => b.effectiveHierarchyLevel - a.effectiveHierarchyLevel || a.email.localeCompare(b.email)
      );
    }
    return map;
  }, [staffHierarchy]);

  const blockedParentIds = useMemo(() => {
    if (editingDeptId === null) return new Set<number>();
    return collectDescendantIds(editingDeptId, departments);
  }, [editingDeptId, departments]);

  const openCreateModal = (parentDept?: RbacDepartmentDto) => {
    setEditingDeptId(null);
    setDraftName('');
    setDraftCode('');
    setDraftSlug('');
    setDraftDescription('');
    setDraftColor(parentDept?.color || 'sky');
    setDraftParentId(parentDept ? String(parentDept.id) : '');
    setDraftHeadUserId('');
    setDraftMinApprovalLevel(parentDept ? Math.min(85, parentDept.minApprovalLevel) : 70);
    setDraftRequiresSenior(true);
    setDraftIsActive(true);
    setDraftSortOrder((departments.length + 1) * 10);
    setDraftReason('');
    setModalOpen(true);
  };

  const openEditModal = (dept: RbacDepartmentDto) => {
    setEditingDeptId(dept.id);
    setDraftName(dept.name);
    setDraftCode(dept.code);
    setDraftSlug(dept.slug);
    setDraftDescription(dept.description || '');
    setDraftColor(dept.color || 'sky');
    setDraftParentId(dept.parentDepartmentId !== null ? String(dept.parentDepartmentId) : '');
    setDraftHeadUserId(dept.headUserId !== null ? String(dept.headUserId) : '');
    setDraftMinApprovalLevel(dept.minApprovalLevel || 70);
    setDraftRequiresSenior(dept.requiresSeniorApproval);
    setDraftIsActive(dept.isActive);
    setDraftSortOrder(dept.sortOrder ?? 50);
    setDraftReason('');
    setModalOpen(true);
  };

  const handleSaveDepartment = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!draftName.trim()) return;
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const token = await getToken();
      const payload = {
        name: draftName.trim(),
        code: draftCode.trim() || undefined,
        slug: draftSlug.trim() || undefined,
        description: draftDescription.trim(),
        color: draftColor,
        parentDepartmentId: draftParentId ? Number(draftParentId) : null,
        headUserId: draftHeadUserId ? Number(draftHeadUserId) : null,
        minApprovalLevel: Number(draftMinApprovalLevel),
        requiresSeniorApproval: draftRequiresSenior,
        isActive: draftIsActive,
        sortOrder: Number(draftSortOrder),
        reason: draftReason.trim() || undefined,
      };

      const url =
        editingDeptId !== null
          ? `/api/governance/departments/${editingDeptId}`
          : '/api/governance/departments';
      const method = editingDeptId !== null ? 'PUT' : 'POST';

      const res = await siteFetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Failed to save department (${res.status})`);

      setModalOpen(false);
      if (res.status === 202 || json.pendingApproval) {
        const reqCode = json.request?.requestCode || 'pending review';
        setNotice(
          `Submitted department change for Senior Approval (${reqCode}). It will execute automatically once approved.`
        );
      } else {
        setNotice(
          editingDeptId !== null
            ? `Updated department "${json.department?.name || draftName}".`
            : `Created department "${json.department?.name || draftName}".`
        );
      }
      await Promise.all([loadData(), refreshAccess()]);
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save department.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/governance/departments/${deleteTarget.id}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to delete department.');
      setNotice(
        `Deleted department "${deleteTarget.name}". Any child departments were re-parented upward.`
      );
      setDeleteTarget(null);
      await Promise.all([loadData(), refreshAccess()]);
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete department.');
    } finally {
      setBusy(false);
    }
  };

  const toggleCollapse = (id: number) => {
    setCollapsedDeptIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleMembers = (id: number) => {
    setExpandedDeptMembers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const approverCount = staffHierarchy.filter((s) => s.canApproveChanges && s.isEmployeeActive).length;

  const renderDepartmentNode = (dept: RbacDepartmentDto, depth: number) => {
    const theme = getColorTheme(dept.color);
    const children = childrenByParent.get(dept.id) || [];
    const members = staffByDept.get(dept.slug) || [];
    const isCollapsed = collapsedDeptIds.has(dept.id);
    const showMembers = expandedDeptMembers.has(dept.id) || (depth === 0 && members.length <= 4);

    return (
      <div key={dept.id} className={depth > 0 ? 'ml-4 sm:ml-7 pl-3 sm:pl-4 border-l border-slate-300/70 dark:border-white/[0.12]' : ''}>
        <div
          className={`rounded-xl border ${theme.border} bg-white dark:bg-[#090F1A] p-3.5 sm:p-4 transition-colors hover:border-sky-400/50`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => toggleCollapse(dept.id)}
                disabled={children.length === 0}
                className={`mt-0.5 p-1 rounded border border-slate-200 dark:border-white/[0.08] text-slate-500 ${
                  children.length === 0 ? 'opacity-30 cursor-default' : 'hover:text-slate-900 dark:hover:text-white'
                }`}
                aria-label={isCollapsed ? 'Expand sub-departments' : 'Collapse sub-departments'}
              >
                {children.length > 0 && isCollapsed ? (
                  <ChevronRight className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${theme.dot} shrink-0`} />
                  <h5 className="text-sm font-semibold text-slate-900 dark:text-slate-50 truncate">
                    {dept.name}
                  </h5>
                  <span
                    className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border ${theme.border} ${theme.bg} ${theme.text}`}
                  >
                    {dept.code}
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/[0.08]">
                    Min Approval: L{dept.minApprovalLevel}+
                  </span>
                  {dept.requiresSeniorApproval && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                      Senior Approval Required
                    </span>
                  )}
                  {!dept.isActive && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-300 border border-rose-500/30">
                      Inactive
                    </span>
                  )}
                </div>

                {dept.description && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">{dept.description}</p>
                )}

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 pt-0.5">
                  <span className="inline-flex items-center gap-1">
                    <UserCheck className="w-3 h-3 text-emerald-500" />
                    Head: {dept.headName || dept.headEmail || 'Unassigned'}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleMembers(dept.id)}
                    className="inline-flex items-center gap-1 hover:text-sky-600 dark:hover:text-sky-300"
                  >
                    <Users className="w-3 h-3" />
                    {members.length} {members.length === 1 ? 'member' : 'members'}
                  </button>
                  <span>slug: {dept.slug}</span>
                  {children.length > 0 && (
                    <span>
                      {children.length} sub-{children.length === 1 ? 'unit' : 'units'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {canManageDepartments && (
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => openCreateModal(dept)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-300 dark:border-white/[0.12] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                >
                  <Plus className="w-3 h-3" />
                  Sub-Dept
                </button>
                <button
                  type="button"
                  onClick={() => openEditModal(dept)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-sky-500/35 bg-sky-500/10 text-[11px] font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-500/20"
                >
                  <Pencil className="w-3 h-3" />
                  Edit
                </button>
                {dept.slug !== 'executive' && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(dept)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-rose-500/35 bg-rose-500/10 text-[11px] font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/20"
                    title="Delete department"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Assigned Staff Reporting Nodes */}
          {showMembers && members.length > 0 && (
            <div className="mt-3 pt-3 border-t border-slate-200 dark:border-white/[0.07] grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
              {members.map((member) => (
                <div
                  key={member.userId}
                  className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.07] bg-slate-50/70 dark:bg-[#06090F] flex flex-col gap-0.5 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {member.displayName || member.email.split('@')[0]}
                    </span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 shrink-0">
                      L{member.effectiveHierarchyLevel}
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 truncate">
                    {member.hierarchyTitle || getSeniorityLabel(member.effectiveHierarchyLevel)}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5">
                    <span className="text-[10px] text-slate-500 truncate">
                      {member.reportsToName ? `Reports → ${member.reportsToName}` : 'Top of reporting line'}
                    </span>
                    {member.canApproveChanges && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                        <ShieldCheck className="w-3 h-3" />
                        Approver
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {!isCollapsed && children.length > 0 && (
          <div className="mt-2.5 space-y-2.5">
            {children.map((child) => renderDepartmentNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Summary */}
      <section className="p-4 sm:p-5 rounded-xl qb-panel space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 className="text-sm font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-sky-500 dark:text-sky-400" />
              Departments &amp; Organizational Approval Hierarchy
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Define departments, parent-child reporting structures, department heads, and minimum seniority rank required to approve employee changes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pendingApprovalCount > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 text-xs font-mono font-semibold text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5" />
                {pendingApprovalCount} Pending Approval{pendingApprovalCount === 1 ? '' : 's'}
              </span>
            )}
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {canManageDepartments && (
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400"
              >
                <Plus className="w-3.5 h-3.5" />
                Create Department
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#080C14]">
            <div className="text-[10px] font-mono uppercase text-slate-500">Departments</div>
            <div className="text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-slate-50">
              {departments.length}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#080C14]">
            <div className="text-[10px] font-mono uppercase text-slate-500">Root Units</div>
            <div className="text-lg font-mono font-bold tabular-nums text-sky-600 dark:text-sky-400">
              {rootDepartments.length}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#080C14]">
            <div className="text-[10px] font-mono uppercase text-slate-500">Senior Approvers</div>
            <div className="text-lg font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {approverCount}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#080C14]">
            <div className="text-[10px] font-mono uppercase text-slate-500">Global Min Rank</div>
            <div className="text-lg font-mono font-bold tabular-nums text-amber-600 dark:text-amber-400">
              L{overview?.controls.minApprovalHierarchyLevel ?? 70}+
            </div>
          </div>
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

      {/* Main Split: Tree + Seniority Ladder */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-8 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h5 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <GitBranch className="w-3.5 h-3.5" />
              Nested Department &amp; Reporting Tree
            </h5>
            <span className="text-[11px] font-mono text-slate-500">
              Cycle-protected hierarchy
            </span>
          </div>

          {loading ? (
            <div className="p-10 rounded-xl qb-panel text-center text-xs text-slate-500">
              Loading organizational hierarchy...
            </div>
          ) : rootDepartments.length === 0 ? (
            <div className="p-10 rounded-xl qb-panel text-center text-xs text-slate-500">
              No departments configured yet. Create your first department to begin building your hierarchy.
            </div>
          ) : (
            <div className="space-y-3">
              {rootDepartments.map((dept) => renderDepartmentNode(dept, 0))}
            </div>
          )}
        </section>

        <aside className="xl:col-span-4 space-y-4">
          <section className="p-4 sm:p-5 rounded-xl qb-panel space-y-3">
            <h5 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-amber-500" />
              Seniority &amp; Approval Ladder
            </h5>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              An employee&apos;s effective authority equals the higher of their assigned role rank or individual seniority level. Self-approval is always blocked.
            </p>
            <div className="space-y-2">
              {SENIORITY_LADDER.slice()
                .reverse()
                .map((tier) => (
                  <div
                    key={tier.level}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#080C14]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {tier.label}
                      </span>
                      {tier.level >= (overview?.controls.minApprovalHierarchyLevel ?? 70) && (
                        <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                          Eligible Approver
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {tier.desc}
                    </p>
                  </div>
                ))}
            </div>
          </section>
        </aside>
      </div>

      {/* Create / Edit Department Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0B1220] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
              <h4 className="text-sm font-display font-bold text-slate-900 dark:text-slate-50">
                {editingDeptId !== null ? 'Edit Department' : 'Create Department'}
              </h4>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveDepartment} className="p-5 space-y-3.5 text-xs max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-mono text-slate-500 mb-1">
                    Department Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="e.g. Risk & Security Operations"
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-slate-500 mb-1">
                    Short Code
                  </label>
                  <input
                    type="text"
                    maxLength={12}
                    value={draftCode}
                    onChange={(e) => setDraftCode(e.target.value.toUpperCase())}
                    placeholder="SEC"
                    className="w-full px-3 py-2 font-mono uppercase rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono text-slate-500 mb-1">
                    Slug (optional)
                  </label>
                  <input
                    type="text"
                    value={draftSlug}
                    onChange={(e) => setDraftSlug(e.target.value)}
                    placeholder="risk_security"
                    className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-slate-500 mb-1">
                    Parent Department
                  </label>
                  <select
                    value={draftParentId}
                    onChange={(e) => setDraftParentId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
                  >
                    <option value="">None (Root Department)</option>
                    {departments
                      .filter((d) => !blockedParentIds.has(d.id))
                      .map((d) => (
                        <option key={d.id} value={String(d.id)}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono text-slate-500 mb-1">
                    Department Head
                  </label>
                  <select
                    value={draftHeadUserId}
                    onChange={(e) => setDraftHeadUserId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Unassigned</option>
                    {staffHierarchy.map((s) => (
                      <option key={s.userId} value={String(s.userId)}>
                        {s.displayName || s.email} (L{s.effectiveHierarchyLevel})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-slate-500 mb-1">
                    Min Approval Seniority
                  </label>
                  <select
                    value={draftMinApprovalLevel}
                    onChange={(e) => setDraftMinApprovalLevel(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
                  >
                    {SENIORITY_LADDER.map((tier) => (
                      <option key={tier.level} value={tier.level}>
                        {tier.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono text-slate-500 mb-1.5">
                  Accent Color
                </label>
                <div className="flex flex-wrap gap-2">
                  {COLOR_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDraftColor(opt.value)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
                        draftColor === opt.value
                          ? `${opt.border} ${opt.bg} ${opt.text}`
                          : 'border-slate-200 dark:border-white/[0.08] text-slate-500'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${opt.dot}`} />
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono text-slate-500 mb-1">
                  Description / Mandate
                </label>
                <textarea
                  rows={2}
                  value={draftDescription}
                  onChange={(e) => setDraftDescription(e.target.value)}
                  placeholder="Scope of responsibilities, approval authority, and escalation rules..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={draftRequiresSenior}
                    onChange={(e) => setDraftRequiresSenior(e.target.checked)}
                    className="accent-amber-500"
                  />
                  Require senior approval for changes
                </label>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={draftIsActive}
                      onChange={(e) => setDraftIsActive(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    Active
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={draftSortOrder}
                    onChange={(e) => setDraftSortOrder(Number(e.target.value))}
                    title="Sort order"
                    className="w-20 px-2 py-1 font-mono rounded bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {!overview?.currentUserAuthority.isRootAdmin &&
                overview?.currentUserAuthority.mustRequestApprovalForFeatures && (
                  <div>
                    <label className="block text-[11px] font-mono text-amber-500 mb-1">
                      Approval Justification (High Security Mode Active)
                    </label>
                    <input
                      type="text"
                      value={draftReason}
                      onChange={(e) => setDraftReason(e.target.value)}
                      placeholder="Explain why this department structure change is needed..."
                      className="w-full px-3 py-2 rounded-lg bg-amber-500/5 border border-amber-500/35 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400 disabled:opacity-60"
                >
                  {busy
                    ? 'Saving...'
                    : editingDeptId !== null
                      ? 'Save Changes'
                      : 'Create Department'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-rose-500/35 bg-white dark:bg-[#0B1220] p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-rose-500/15 text-rose-500 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                  Delete Department &quot;{deleteTarget.name}&quot;?
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Child departments will automatically re-parent to{' '}
                  {deleteTarget.parentDepartmentName || 'the root level'}. Existing audit history stays preserved.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmDelete()}
                className="px-3.5 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-semibold hover:bg-rose-400 disabled:opacity-60"
              >
                {busy ? 'Deleting...' : 'Delete Department'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
