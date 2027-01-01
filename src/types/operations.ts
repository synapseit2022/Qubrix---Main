export type BosSubTab = 'overview' | 'okrs' | 'tasks' | 'sops' | 'kpis';

export interface BosDepartmentDto {
  id: number;
  code: string;
  name: string;
  leadName: string;
  leadEmail: string;
  budgetUsd: number;
  headcountTarget: number;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export type BosOkrStatus = 'on_track' | 'at_risk' | 'behind' | 'completed';

export interface BosOkrDto {
  id: number;
  objective: string;
  keyResult: string;
  department: string;
  ownerEmail: string;
  quarter: string;
  targetValue: number;
  currentValue: number;
  unit: string;
  progressPct: number;
  status: BosOkrStatus;
  createdAt: string;
  updatedAt: string;
}

export type BosTaskPriority = 'low' | 'medium' | 'high' | 'critical';
export type BosTaskStatus = 'backlog' | 'in_progress' | 'review' | 'done';

export interface BosTaskDto {
  id: number;
  title: string;
  description: string;
  department: string;
  assigneeEmail: string;
  priority: BosTaskPriority;
  status: BosTaskStatus;
  dueDate: string;
  okrId: number | null;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export type BosSopStatus = 'draft' | 'published' | 'archived';

export interface BosSopDto {
  id: number;
  title: string;
  department: string;
  category: string;
  version: string;
  ownerEmail: string;
  status: BosSopStatus;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export type BosKpiTrend = 'up' | 'flat' | 'down';

export interface BosKpiDto {
  id: number;
  name: string;
  department: string;
  metricValue: number;
  targetValue: number;
  unit: string;
  periodLabel: string;
  trend: BosKpiTrend;
  ownerEmail: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface BosOverviewDto {
  departments: BosDepartmentDto[];
  okrs: BosOkrDto[];
  tasks: BosTaskDto[];
  sops: BosSopDto[];
  kpis: BosKpiDto[];
}

// ============================================================================
// HUMAN RESOURCE MANAGEMENT (HRM)
// ============================================================================

export type HrmSubTab = 'directory' | 'attendance' | 'leave' | 'payroll' | 'reviews';

export type EmploymentType = 'full_time' | 'part_time' | 'contractor' | 'intern';
export type WorkMode = 'remote' | 'hybrid' | 'onsite';
export type EmployeeStatus = 'active' | 'on_leave' | 'offboarded';

export interface HrEmployeeDto {
  id: number;
  userId: number | null;
  employeeCode: string;
  fullName: string;
  email: string;
  jobTitle: string;
  department: string;
  employmentType: EmploymentType;
  workLocation: WorkMode;
  baseSalaryUsd: number;
  startDate: string;
  status: EmployeeStatus;
  managerEmail: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface HrAttendanceLogDto {
  id: number;
  employeeId: number;
  employeeEmail: string;
  workDate: string;
  clockInAt: string;
  clockOutAt: string | null;
  hoursWorked: number;
  workMode: WorkMode;
  note: string;
  createdAt: string;
}

export type LeaveType = 'pto' | 'sick' | 'unpaid' | 'parental';
export type LeaveStatus = 'pending' | 'approved' | 'rejected';

export interface HrLeaveRequestDto {
  id: number;
  employeeId: number;
  employeeEmail: string;
  employeeName: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  daysCount: number;
  reason: string;
  status: LeaveStatus;
  reviewedByEmail: string;
  reviewNote: string;
  reviewedAt: string | null;
  createdAt: string;
}

export type PayrollStatus = 'draft' | 'approved' | 'paid';

export interface HrPayrollRunDto {
  id: number;
  employeeId: number;
  employeeEmail: string;
  employeeName: string;
  periodMonth: string;
  basePayUsd: number;
  bonusUsd: number;
  deductionsUsd: number;
  netPayUsd: number;
  status: PayrollStatus;
  paymentRef: string;
  paidAt: string | null;
  createdAt: string;
}

export type ReviewStatus = 'draft' | 'shared' | 'acknowledged';

export interface HrPerformanceReviewDto {
  id: number;
  employeeId: number;
  employeeEmail: string;
  employeeName: string;
  reviewerEmail: string;
  reviewPeriod: string;
  rating: number;
  strengths: string;
  improvements: string;
  goalsNextPeriod: string;
  status: ReviewStatus;
  createdAt: string;
  updatedAt: string;
}

export interface HrmOverviewDto {
  currentEmployee: HrEmployeeDto | null;
  employees: HrEmployeeDto[];
  attendance: HrAttendanceLogDto[];
  leaveRequests: HrLeaveRequestDto[];
  payrollRuns: HrPayrollRunDto[];
  reviews: HrPerformanceReviewDto[];
}

// ============================================================================
// REAL-TIME EMPLOYEE CHAT
// ============================================================================

export type ChatMediaKind = 'image' | 'video' | 'file';

export interface ChatAttachmentDto {
  id: number;
  storedName: string;
  originalName: string;
  mimeType: string;
  mediaKind: ChatMediaKind;
  sizeBytes: number;
  url: string;
  downloadUrl: string;
}

export interface ChatChannelMemberDto {
  id: number;
  channelId: number;
  userId: number;
  userEmail: string;
  userName: string;
  userRole: string;
  membershipStatus: 'joined' | 'left';
  addedByEmail: string;
  joinedAt: string;
}

export interface ChatDirectoryPersonDto {
  userId: number;
  email: string;
  displayName: string;
  role: string;
  department: string;
  jobTitle: string;
  isStaff: boolean;
}

export interface ChatChannelDto {
  id: number;
  slug: string;
  name: string;
  description: string;
  department: string;
  isPrivate: boolean;
  createdByEmail: string;
  createdAt: string;
  messageCount?: number;
  memberCount?: number;
  membershipStatus?: 'joined' | 'left' | 'available';
  members?: ChatChannelMemberDto[];
}

export interface ChatMessageDto {
  id: number;
  channelId: number;
  senderUserId: number | null;
  senderEmail: string;
  senderName: string;
  senderRole: string;
  messageType: 'text' | 'system';
  body: string;
  attachments: ChatAttachmentDto[];
  reactions: Record<string, string[]>;
  replyToId: number | null;
  createdAt: string;
}

export interface ChatPresenceMemberDto {
  userId: number;
  email: string;
  name: string;
  role: string;
  channelId: number | null;
}

// ============================================================================
// MEMBER QUESTIONNAIRES & SURVEYS
// ============================================================================

export type QuestionnaireSubTab = 'member' | 'builder' | 'analytics';

export type QuestionType = 'text' | 'single_choice' | 'multi_choice' | 'rating_1_5' | 'boolean';
export type QuestionnaireCategory = 'onboarding' | 'product' | 'trading_profile' | 'satisfaction';
export type QuestionnaireAudience = 'all' | 'free' | 'pro' | 'vip';

export interface QuestionnaireQuestionDto {
  id: string;
  prompt: string;
  type: QuestionType;
  required: boolean;
  options?: string[];
}

export interface QuestionnaireDto {
  id: number;
  title: string;
  description: string;
  category: QuestionnaireCategory;
  targetAudience: QuestionnaireAudience;
  questions: QuestionnaireQuestionDto[];
  isActive: boolean;
  allowMultiple: boolean;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
  responseCount?: number;
  userSubmitted?: boolean;
  userLastSubmittedAt?: string | null;
}

export interface QuestionnaireResponseDto {
  id: number;
  questionnaireId: number;
  userId: number;
  userEmail: string;
  userPackageSlug: string;
  answers: Record<string, string | string[] | number | boolean>;
  submittedAt: string;
}

export interface QuestionnaireQuestionSummaryDto {
  questionId: string;
  prompt: string;
  type: QuestionType;
  totalAnswers: number;
  averageRating?: number;
  optionCounts?: Array<{ label: string; count: number; pct: number }>;
  recentTextAnswers?: string[];
}

export interface QuestionnaireAnalyticsDto {
  questionnaire: QuestionnaireDto;
  totalResponses: number;
  responses: QuestionnaireResponseDto[];
  questionSummaries: QuestionnaireQuestionSummaryDto[];
}

// ============================================================================
// PURE CALCULATION HELPERS (Shared & Unit Tested)
// ============================================================================

export function computeOkrProgressPct(currentValue: number, targetValue: number): number {
  if (!Number.isFinite(targetValue) || targetValue <= 0) return 0;
  if (!Number.isFinite(currentValue) || currentValue <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((currentValue / targetValue) * 100)));
}

export function computeNetPayUsd(basePayUsd: number, bonusUsd: number, deductionsUsd: number): number {
  const base = Number.isFinite(basePayUsd) ? Math.max(0, basePayUsd) : 0;
  const bonus = Number.isFinite(bonusUsd) ? Math.max(0, bonusUsd) : 0;
  const deductions = Number.isFinite(deductionsUsd) ? Math.max(0, deductionsUsd) : 0;
  return Number(Math.max(0, base + bonus - deductions).toFixed(2));
}

export function computeHoursWorked(clockIn: Date | string, clockOut: Date | string): number {
  const start = new Date(clockIn).getTime();
  const end = new Date(clockOut).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Number(((end - start) / 3_600_000).toFixed(2));
}
