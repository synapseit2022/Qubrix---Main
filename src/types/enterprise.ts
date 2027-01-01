export type ErpModuleKey =
  | '01_business_os'
  | '02_hrm'
  | '03_finance'
  | '04_crm'
  | '05_sales'
  | '06_projects'
  | '07_procurement'
  | '08_inventory'
  | '09_documents'
  | '10_communication'
  | '11_support'
  | '12_marketing'
  | '13_it'
  | '14_bi'
  | '15_legal'
  | '16_knowledge'
  | '17_ai_workforce'
  | 'sys_admin';

export type ErpViewKind =
  | 'records'
  | 'finance_overview'
  | 'finance_ledger'
  | 'finance_accounts'
  | 'finance_invoices'
  | 'finance_reports'
  | 'crm_dashboard'
  | 'crm_pipeline'
  | 'crm_directory'
  | 'crm_import'
  | 'projects_board'
  | 'projects_gantt'
  | 'inventory_table'
  | 'bi_analytics'
  | 'ai_agents'
  | 'ai_approvals'
  | 'sys_companies'
  | 'sys_audit'
  | 'sys_health'
  | 'legacy_bos'
  | 'legacy_hrm'
  | 'legacy_letters'
  | 'legacy_chat';

export interface ErpSubmoduleDef {
  id: string;
  label: string;
  description: string;
  viewKind: ErpViewKind;
  legacyTab?: 'bos' | 'hrm' | 'letters' | 'chat';
  legacySubTab?: string;
  statuses?: string[];
  amountLabel?: string;
  counterpartyLabel?: string;
  dateLabel?: string;
  categoryOptions?: string[];
  badge?: string;
  filterKey?: string;
}

export interface ErpModuleDef {
  key: ErpModuleKey;
  code: string;
  label: string;
  shortLabel: string;
  description: string;
  badge?: 'High priority' | 'Strategic' | 'Admin only';
  adminOnly?: boolean;
  note?: string;
  submodules: ErpSubmoduleDef[];
}

export interface ErpCompanyDTO {
  id: number;
  code: string;
  name: string;
  parentCompanyId: number | null;
  industry: string;
  registrationNo: string;
  taxId: string;
  currency: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface ErpFinanceAccountDTO {
  id: number;
  companyId: number;
  accountCode: string;
  name: string;
  accountType: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
  subType: string;
  currency: string;
  openingBalanceUsd: number;
  currentBalanceUsd?: number;
  description: string;
  isBankAccount: boolean;
  isActive: boolean;
}

export interface ErpJournalEntryDTO {
  id: number;
  companyId: number;
  entryRef: string;
  entryDate: string;
  entryType: string;
  category: string;
  description: string;
  debitAccountCode: string;
  creditAccountCode: string;
  amountUsd: number;
  status: string;
  sourceModule: string;
  sourceEntityType: string;
  sourceEntityId: string;
  idempotencyKey: string | null;
  createdByEmail: string;
  approvedByEmail: string;
  approvedAt: string | null;
  createdAt: string;
}

export interface ErpInvoiceBillDTO {
  id: number;
  companyId: number;
  docType: 'invoice' | 'bill';
  docNumber: string;
  counterpartyName: string;
  counterpartyEmail: string;
  issueDate: string;
  dueDate: string;
  subtotalUsd: number;
  taxUsd: number;
  totalUsd: number;
  paidUsd: number;
  status: string;
  isRecurring: boolean;
  recurrenceRule: string;
  notes: string;
  createdAt: string;
}

export interface ErpFinanceSummaryDTO {
  totalIncomeUsd: number;
  totalExpensesUsd: number;
  totalPayrollUsd: number;
  netProfitUsd: number;
  cashBalanceUsd: number;
  accountsReceivableUsd: number;
  accountsPayableUsd: number;
  pendingApprovalsCount: number;
  payrollSyncedCount: number;
  byCategory: Array<{ category: string; type: string; totalUsd: number }>;
  monthlySeries: Array<{ month: string; incomeUsd: number; expenseUsd: number; payrollUsd: number; profitUsd: number }>;
  incomeStatement: {
    revenue: number;
    payrollExpenses: number;
    operatingExpenses: number;
    totalExpenses: number;
    netIncome: number;
  };
  balanceSheet: {
    cashAndBank: number;
    accountsReceivable: number;
    inventoryAndAssets: number;
    totalAssets: number;
    accountsPayable: number;
    totalLiabilities: number;
    equity: number;
  };
}

export interface ErpCrmRecordDTO {
  id: number;
  companyId: number;
  recordType: 'lead' | 'customer' | 'contact' | 'deal';
  name: string;
  companyName: string;
  email: string;
  phone: string;
  segment: string;
  stage: 'lead' | 'qualified' | 'proposal' | 'won' | 'lost';
  dealValueUsd: number;
  probabilityPct: number;
  expectedCloseDate: string;
  ownerEmail: string;
  source: string;
  nextFollowUpAt: string;
  notes: string;
  activityLogJson: Array<{ at: string; type: string; summary: string; actor: string }>;
  createdAt: string;
}

export interface ErpProjectDTO {
  id: number;
  companyId: number;
  code: string;
  name: string;
  description: string;
  department: string;
  managerEmail: string;
  status: string;
  priority: string;
  startDate: string;
  endDate: string;
  budgetUsd: number;
  actualSpentUsd: number;
  progressPct: number;
  teamEmailsJson: string[];
  createdAt: string;
}

export interface ErpProjectTaskDTO {
  id: number;
  companyId: number;
  projectId: number;
  title: string;
  description: string;
  assigneeEmail: string;
  status: 'todo' | 'in_progress' | 'review' | 'done';
  priority: string;
  isMilestone: boolean;
  startDate: string;
  dueDate: string;
  dependsOnTaskId: number | null;
  estimatedHours: number;
  loggedHours: number;
  createdAt: string;
}

export interface ErpInventoryItemDTO {
  id: number;
  companyId: number;
  itemKind: 'product' | 'asset';
  sku: string;
  name: string;
  category: string;
  warehouse: string;
  quantity: number;
  reorderLevel: number;
  unitCostUsd: number;
  totalValueUsd: number;
  assignedToEmail: string;
  conditionStatus: string;
  purchaseDate: string;
  salvageValueUsd: number;
  usefulLifeYears: number;
  lastMaintenanceAt: string;
  nextMaintenanceAt: string;
  status: string;
  notes: string;
  createdAt: string;
}

export interface ErpAiAgentDTO {
  id: number;
  companyId: number;
  code: string;
  name: string;
  roleTitle: string;
  specialty: string;
  allowedModulesJson: string[];
  canReadFinancials: boolean;
  canReadHr: boolean;
  canReadCrm: boolean;
  canDraftActions: boolean;
  requiresHumanApproval: boolean;
  monthlyTokenBudget: number;
  tokensUsed: number;
  costUsd: number;
  systemPrompt: string;
  status: 'active' | 'paused';
  createdAt: string;
}

export interface ErpAiApprovalDTO {
  id: number;
  companyId: number;
  agentId: number;
  agentName?: string;
  agentCode?: string;
  workflowName: string;
  actionType: string;
  targetModule: string;
  summary: string;
  proposedPayloadJson: Record<string, unknown>;
  riskLevel: 'low' | 'medium' | 'high';
  status: 'pending' | 'approved' | 'rejected' | 'executed' | 'changes_requested' | 'cancelled';
  requestedByEmail: string;
  reviewedByEmail: string;
  reviewNote: string;
  reviewedAt: string | null;
  tokensUsed: number;
  costUsd: number;
  createdAt: string;
}

export interface ErpRecordDTO {
  id: number;
  companyId: number;
  moduleKey: string;
  submoduleKey: string;
  code: string;
  title: string;
  summary: string;
  status: string;
  priority: string;
  category: string;
  department: string;
  ownerEmail: string;
  counterparty: string;
  amountUsd: number;
  startDate: string;
  dueDate: string;
  tagsJson: string[];
  sourceIdempotencyKey: string | null;
  dataJson: Record<string, unknown>;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface ErpAuditLogDTO {
  id: number;
  companyId: number | null;
  actorEmail: string;
  action: string;
  moduleKey: string;
  submoduleKey: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface ErpBiSnapshotDTO {
  company: ErpCompanyDTO;
  finance: ErpFinanceSummaryDTO;
  hr: {
    headcount: number;
    activeEmployees: number;
    pendingLeaves: number;
    monthlyPayrollUsd: number;
  };
  crm: {
    totalLeads: number;
    qualifiedLeads: number;
    wonDeals: number;
    customers: number;
    pipelineValueUsd: number;
    conversionRatePct: number;
  };
  projects: {
    totalProjects: number;
    activeProjects: number;
    completedProjects: number;
    overdueProjects: number;
    totalBudgetUsd: number;
    totalSpentUsd: number;
    totalLoggedHours: number;
  };
  inventory: {
    totalSkus: number;
    totalAssets: number;
    lowStockCount: number;
    totalInventoryValueUsd: number;
    totalAssetValueUsd: number;
  };
  recordsByModule: Array<{ moduleKey: string; count: number }>;
  ai: {
    totalAgents: number;
    activeAgents: number;
    pendingApprovals: number;
    tokensUsed: number;
    costUsd: number;
  };
}
