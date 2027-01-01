export type RbacPermissionKey =
  | 'view_university_crm'
  | 'manage_university_crm'
  | 'manage_uni_budgets_payouts'
  | 'manage_uni_merch_shipping'
  | 'issue_uni_certificates'
  | 'send_uni_emails'
  | 'view_support_inbox'
  | 'manage_support_tickets'
  | 'manage_support_routing'
  | 'manage_rbac'
  | 'manage_employee_access'
  | 'view_bos_workspace'
  | 'manage_bos_workspace'
  | 'view_hrm_workspace'
  | 'manage_hrm_payroll'
  | 'view_billing_ledger'
  | 'issue_billing_refunds'
  | 'manage_agencies_crm'
  | 'publish_announcements'
  | 'manage_security_cms'
  | 'manage_system_upgrades'
  | 'manage_api_integrations'
  | 'manage_kill_switch'
  | 'manage_departments'
  | 'approve_governance_requests';

export interface RbacPermissionDefinition {
  key: RbacPermissionKey;
  label: string;
  description: string;
  category:
    | 'University & Club CRM'
    | 'Company Support & Routing'
    | 'Employee RBAC & Access'
    | 'Business Ops & HRM'
    | 'Billing, CRM & Platform';
}

export const RBAC_PERMISSION_DEFINITIONS: RbacPermissionDefinition[] = [
  {
    key: 'view_university_crm',
    label: 'View University & Club CRM',
    description: 'Read university profiles, contacts, tiers, campaigns, and reports.',
    category: 'University & Club CRM',
  },
  {
    key: 'manage_university_crm',
    label: 'Manage Partnerships & Agreements',
    description: 'Create/edit universities, contacts, applications, agreements, renewals, and referral links.',
    category: 'University & Club CRM',
  },
  {
    key: 'manage_uni_budgets_payouts',
    label: 'Manage Club Budgets & Rewards',
    description: 'Allocate sponsorship budgets and approve/mark club revenue reward payouts.',
    category: 'University & Club CRM',
  },
  {
    key: 'manage_uni_merch_shipping',
    label: 'Manage Merch & Global Shipping',
    description: 'Adjust merchandise inventory stock and dispatch international shipping records.',
    category: 'University & Club CRM',
  },
  {
    key: 'issue_uni_certificates',
    label: 'Issue & Revoke Certificates',
    description: 'Generate verifiable club partnership and ambassador certificates.',
    category: 'University & Club CRM',
  },
  {
    key: 'send_uni_emails',
    label: 'Send Templates & Follow-Ups',
    description: 'Edit email templates, automated follow-up rules, and dispatch follow-up emails.',
    category: 'University & Club CRM',
  },
  {
    key: 'view_support_inbox',
    label: 'View Support & Messages Inbox',
    description: 'Access department conversations and reply to member messages.',
    category: 'Company Support & Routing',
  },
  {
    key: 'manage_support_tickets',
    label: 'Manage & Reassign Conversations',
    description: 'Update ticket status/priority, add internal notes, and assign employees.',
    category: 'Company Support & Routing',
  },
  {
    key: 'manage_support_routing',
    label: 'Configure Departments & Routing',
    description: 'Create company departments, SLAs, and automatic keyword/category routing rules.',
    category: 'Company Support & Routing',
  },
  {
    key: 'manage_rbac',
    label: 'Create & Edit RBAC Roles',
    description: 'Define custom roles and configure permission matrices.',
    category: 'Employee RBAC & Access',
  },
  {
    key: 'manage_employee_access',
    label: 'Manage Employee Access & Departments',
    description: 'Assign roles, departments, direct overrides, and suspend/activate employee access.',
    category: 'Employee RBAC & Access',
  },
  {
    key: 'view_bos_workspace',
    label: 'View Business OS',
    description: 'Access company OKRs, operations tasks, SOPs, and department KPIs.',
    category: 'Business Ops & HRM',
  },
  {
    key: 'manage_bos_workspace',
    label: 'Manage Business OS',
    description: 'Create and modify departments, OKRs, tasks, SOPs, and KPIs.',
    category: 'Business Ops & HRM',
  },
  {
    key: 'view_hrm_workspace',
    label: 'View HRM Directory & Attendance',
    description: 'View employee profiles, shift logs, and leave requests.',
    category: 'Business Ops & HRM',
  },
  {
    key: 'manage_hrm_payroll',
    label: 'Manage HRM, Leave & Payroll',
    description: 'Approve leave requests, run payroll, and publish performance reviews.',
    category: 'Business Ops & HRM',
  },
  {
    key: 'view_billing_ledger',
    label: 'View Billing & Invoices',
    description: 'Inspect checkout ledger records and revenue analytics.',
    category: 'Billing, CRM & Platform',
  },
  {
    key: 'issue_billing_refunds',
    label: 'Verify Payments & Issue Refunds',
    description: 'Approve manual payments and issue invoice refunds.',
    category: 'Billing, CRM & Platform',
  },
  {
    key: 'manage_agencies_crm',
    label: 'Manage Agencies & Member CRM',
    description: 'Manage marketing agencies, payouts, and member retention tags.',
    category: 'Billing, CRM & Platform',
  },
  {
    key: 'publish_announcements',
    label: 'Publish Comms & Surveys',
    description: 'Publish banners, changelogs, and manage questionnaires.',
    category: 'Billing, CRM & Platform',
  },
  {
    key: 'manage_security_cms',
    label: 'Manage Sessions & Legal CMS',
    description: 'Revoke user sessions and edit Terms, Privacy, and FAQ documents.',
    category: 'Billing, CRM & Platform',
  },
  {
    key: 'manage_system_upgrades',
    label: 'Manage System Upgrades',
    description: 'Create backups, run migrations, and execute platform upgrades.',
    category: 'Billing, CRM & Platform',
  },
  {
    key: 'manage_api_integrations',
    label: 'Manage External API Integrations',
    description: 'Connect, configure, and test third-party company APIs.',
    category: 'Billing, CRM & Platform',
  },
  {
    key: 'manage_departments',
    label: 'Create & Manage RBAC Departments',
    description: 'Create departments, build parent-child org hierarchies, and assign department heads.',
    category: 'Employee RBAC & Access',
  },
  {
    key: 'approve_governance_requests',
    label: 'Approve Senior Change Requests',
    description: 'Review and approve/reject employee requests to toggle features, signals, or settings.',
    category: 'Employee RBAC & Access',
  },
  {
    key: 'manage_kill_switch',
    label: 'Emergency Kill-Switch & Lockdown',
    description: 'Engage full site close, signal engine off, and high security lockdown controls.',
    category: 'Billing, CRM & Platform',
  },
];

export const ALL_RBAC_PERMISSION_KEYS: RbacPermissionKey[] = RBAC_PERMISSION_DEFINITIONS.map(
  (d) => d.key
);

export function emptyRbacPermissionMap(fill = false): Record<RbacPermissionKey, boolean> {
  const out = {} as Record<RbacPermissionKey, boolean>;
  for (const key of ALL_RBAC_PERMISSION_KEYS) {
    out[key] = fill;
  }
  return out;
}

export interface RbacRoleDto {
  id: number;
  slug: string;
  name: string;
  description: string;
  isSystem: boolean;
  hierarchyLevel: number;
  permissions: Record<RbacPermissionKey, boolean>;
  isActive: boolean;
  assignedUserCount?: number;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface RbacEmployeeAccessRecordDto {
  userId: number;
  email: string;
  displayName: string | null;
  baseRole: string;
  isUserSuspended: boolean;
  hrEmployeeId: number | null;
  employeeCode: string | null;
  jobTitle: string | null;
  departmentSlug: string;
  departmentName: string;
  hierarchyTitle?: string;
  seniorityLevel?: number;
  effectiveHierarchyLevel?: number;
  reportsToUserId?: number | null;
  canApproveChanges?: boolean;
  isEmployeeActive: boolean;
  canReceiveRoutedTickets: boolean;
  maxConcurrentTickets: number;
  assignedRoles: Array<{
    roleSlug: string;
    roleName: string;
    isPrimary: boolean;
    assignedByEmail: string;
    notes: string;
  }>;
  directPermissions: Partial<Record<RbacPermissionKey, boolean>>;
  effectivePermissions: Record<RbacPermissionKey, boolean>;
  accessNotes: string;
  updatedAt: string | null;
}

export interface RbacSessionSummary {
  assignedRoleSlugs: string[];
  departmentSlug: string;
  departmentName: string;
  hierarchyTitle?: string;
  seniorityLevel?: number;
  effectiveHierarchyLevel?: number;
  canApproveChanges?: boolean;
  isEmployeeActive: boolean;
  canReceiveRoutedTickets: boolean;
  permissions: Record<RbacPermissionKey, boolean>;
}

export interface RbacAuditEntryDto {
  id: number;
  actorEmail: string;
  action: string;
  target: string;
  details: string;
  createdAt: string;
}

export function normalizeRoleSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

export function resolveEffectiveRbacPermissions(input: {
  baseRole: string;
  isBootstrapAdmin?: boolean;
  isSuspended?: boolean;
  isEmployeeActive?: boolean;
  rolesPermissions: Array<Record<string, boolean>>;
  directPermissions?: Record<string, boolean> | null;
}): Record<RbacPermissionKey, boolean> {
  if (input.isBootstrapAdmin || input.baseRole === 'admin') {
    return emptyRbacPermissionMap(true);
  }
  if (input.isSuspended || input.isEmployeeActive === false) {
    return emptyRbacPermissionMap(false);
  }
  const resolved = emptyRbacPermissionMap(false);
  for (const rolePerms of input.rolesPermissions) {
    if (!rolePerms) continue;
    for (const key of ALL_RBAC_PERMISSION_KEYS) {
      if (rolePerms[key] === true) {
        resolved[key] = true;
      }
    }
  }
  if (input.directPermissions) {
    for (const key of ALL_RBAC_PERMISSION_KEYS) {
      if (typeof input.directPermissions[key] === 'boolean') {
        resolved[key] = Boolean(input.directPermissions[key]);
      }
    }
  }
  return resolved;
}
