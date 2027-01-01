export type DepartmentColor = 'sky' | 'emerald' | 'indigo' | 'amber' | 'rose' | 'slate';

export type ApprovalStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'executed'
  | 'failed';

export type ApprovalCategory =
  | 'kill_switch'
  | 'security_mode'
  | 'signals_control'
  | 'feature_toggle'
  | 'rbac_role'
  | 'employee_access'
  | 'department_change'
  | 'platform_settings'
  | 'custom';

export interface ApprovalDecisionEntry {
  userId: number;
  email: string;
  name: string;
  hierarchyLevel: number;
  decision: 'approved' | 'rejected';
  comment: string;
  decidedAt: string;
}

export interface RbacDepartmentDto {
  id: number;
  slug: string;
  name: string;
  code: string;
  description: string;
  parentDepartmentId: number | null;
  parentDepartmentName: string | null;
  headUserId: number | null;
  headEmail: string;
  headName: string | null;
  color: DepartmentColor;
  minApprovalLevel: number;
  requiresSeniorApproval: boolean;
  isActive: boolean;
  sortOrder: number;
  memberCount: number;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface GovernanceApprovalRequestDto {
  id: number;
  requestCode: string;
  status: ApprovalStatus;
  category: ApprovalCategory;
  actionType: string;
  targetKey: string;
  title: string;
  reason: string;
  beforeSnapshot: Record<string, unknown>;
  proposedPayload: Record<string, unknown>;
  requestedByUserId: number | null;
  requestedByEmail: string;
  requestedByName: string;
  requesterDepartmentSlug: string;
  requesterHierarchyLevel: number;
  departmentSlug: string;
  requiredSeniorityLevel: number;
  requiredApprovals: number;
  highSecuritySnapshot: boolean;
  approvals: ApprovalDecisionEntry[];
  approvedCount: number;
  rejectedCount: number;
  reviewedByEmail: string | null;
  reviewComment: string;
  reviewedAt: string | null;
  executedAt: string | null;
  executionError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GovernanceControlsDto {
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
  lastEmergencyActionAt: string | null;
  lastEmergencyActionBy: string;
  updatedAt: string;
}

export interface HierarchyStaffNodeDto {
  userId: number;
  email: string;
  displayName: string | null;
  baseRole: string;
  departmentSlug: string;
  departmentName: string;
  hierarchyTitle: string;
  seniorityLevel: number;
  effectiveHierarchyLevel: number;
  reportsToUserId: number | null;
  reportsToName: string | null;
  canApproveChanges: boolean;
  isEmployeeActive: boolean;
  isUserSuspended: boolean;
  assignedRoleNames: string[];
}

export interface GovernanceOverviewDto {
  controls: GovernanceControlsDto;
  pendingApprovalCount: number;
  requests: GovernanceApprovalRequestDto[];
  departments: RbacDepartmentDto[];
  staffHierarchy: HierarchyStaffNodeDto[];
  currentUserAuthority: {
    userId: number;
    email: string;
    isAdmin: boolean;
    isRootAdmin: boolean;
    effectiveHierarchyLevel: number;
    departmentSlug: string;
    canApprove: boolean;
    canToggleEmergency: boolean;
    mustRequestApprovalForFeatures: boolean;
  };
  auditLogs: Array<{
    id: number;
    actorEmail: string;
    action: string;
    target: string;
    details: string;
    createdAt: string;
  }>;
}

export const SENIORITY_LADDER: Array<{ level: number; label: string; desc: string }> = [
  { level: 10, label: 'L10 · Member / External', desc: 'Standard platform user without internal privileges.' },
  { level: 25, label: 'L25 · Junior / Intern', desc: 'Read-only or scoped entry tasks; all changes need senior approval.' },
  { level: 40, label: 'L40 · Analyst / Associate', desc: 'Submits feature, signal, and configuration change requests.' },
  { level: 55, label: 'L55 · Senior Specialist', desc: 'Experienced operator; reviews minor tickets and prepares drafts.' },
  { level: 70, label: 'L70 · Manager / Team Lead', desc: 'Default senior approver for department and feature toggles.' },
  { level: 85, label: 'L85 · Director / Dept Head', desc: 'Approves cross-department RBAC, security, and operational actions.' },
  { level: 95, label: 'L95 · Executive / VP', desc: 'Executive oversight across all departments and emergency escalations.' },
  { level: 100, label: 'L100 · Super Admin / Owner', desc: 'Full unrestricted control including emergency kill-switches.' },
];

export function getSeniorityLabel(level: number): string {
  if (level >= 100) return 'L100 · Super Admin';
  if (level >= 90) return `L${level} · Executive`;
  if (level >= 80) return `L${level} · Dept Head`;
  if (level >= 65) return `L${level} · Lead / Manager`;
  if (level >= 50) return `L${level} · Senior`;
  if (level >= 35) return `L${level} · Analyst`;
  if (level >= 20) return `L${level} · Junior`;
  return `L${level} · Member`;
}
