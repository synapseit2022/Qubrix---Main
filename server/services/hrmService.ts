import { and, desc, eq, isNull, or } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  hrAttendanceLogs,
  hrEmployees,
  hrLeaveRequests,
  hrPayrollRuns,
  hrPerformanceReviews,
  users,
} from '../../src/db/schema.ts';
import {
  computeHoursWorked,
  computeNetPayUsd,
  EmployeeStatus,
  EmploymentType,
  HrAttendanceLogDto,
  HrEmployeeDto,
  HrLeaveRequestDto,
  HrmOverviewDto,
  HrPayrollRunDto,
  HrPerformanceReviewDto,
  LeaveStatus,
  LeaveType,
  PayrollStatus,
  ReviewStatus,
  WorkMode,
} from '../../src/types/operations.ts';

function serializeEmployee(r: typeof hrEmployees.$inferSelect): HrEmployeeDto {
  return {
    id: r.id,
    userId: r.userId ?? null,
    employeeCode: r.employeeCode,
    fullName: r.fullName,
    email: r.email,
    jobTitle: r.jobTitle,
    department: r.department,
    employmentType: r.employmentType as EmploymentType,
    workLocation: r.workLocation as WorkMode,
    baseSalaryUsd: r.baseSalaryUsd,
    startDate: r.startDate,
    status: r.status as EmployeeStatus,
    managerEmail: r.managerEmail,
    notes: r.notes,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function serializeAttendance(r: typeof hrAttendanceLogs.$inferSelect): HrAttendanceLogDto {
  return {
    id: r.id,
    employeeId: r.employeeId,
    employeeEmail: r.employeeEmail,
    workDate: r.workDate,
    clockInAt: r.clockInAt.toISOString(),
    clockOutAt: r.clockOutAt ? r.clockOutAt.toISOString() : null,
    hoursWorked: r.hoursWorked,
    workMode: r.workMode as WorkMode,
    note: r.note,
    createdAt: r.createdAt.toISOString(),
  };
}

function serializeLeave(r: typeof hrLeaveRequests.$inferSelect): HrLeaveRequestDto {
  return {
    id: r.id,
    employeeId: r.employeeId,
    employeeEmail: r.employeeEmail,
    employeeName: r.employeeName,
    leaveType: r.leaveType as LeaveType,
    startDate: r.startDate,
    endDate: r.endDate,
    daysCount: r.daysCount,
    reason: r.reason,
    status: r.status as LeaveStatus,
    reviewedByEmail: r.reviewedByEmail,
    reviewNote: r.reviewNote,
    reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  };
}

function serializePayroll(r: typeof hrPayrollRuns.$inferSelect): HrPayrollRunDto {
  return {
    id: r.id,
    employeeId: r.employeeId,
    employeeEmail: r.employeeEmail,
    employeeName: r.employeeName,
    periodMonth: r.periodMonth,
    basePayUsd: r.basePayUsd,
    bonusUsd: r.bonusUsd,
    deductionsUsd: r.deductionsUsd,
    netPayUsd: r.netPayUsd,
    status: r.status as PayrollStatus,
    paymentRef: r.paymentRef,
    paidAt: r.paidAt ? r.paidAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  };
}

function serializeReview(r: typeof hrPerformanceReviews.$inferSelect): HrPerformanceReviewDto {
  return {
    id: r.id,
    employeeId: r.employeeId,
    employeeEmail: r.employeeEmail,
    employeeName: r.employeeName,
    reviewerEmail: r.reviewerEmail,
    reviewPeriod: r.reviewPeriod,
    rating: r.rating,
    strengths: r.strengths,
    improvements: r.improvements,
    goalsNextPeriod: r.goalsNextPeriod,
    status: r.status as ReviewStatus,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export async function findEmployeeForUser(userId: number, email: string): Promise<HrEmployeeDto | null> {
  const cleanEmail = email.trim().toLowerCase();
  const [row] = await db
    .select()
    .from(hrEmployees)
    .where(or(eq(hrEmployees.userId, userId), eq(hrEmployees.email, cleanEmail)))
    .limit(1);
  return row ? serializeEmployee(row) : null;
}

export async function isWorkspaceStaffUser(user: {
  id: number;
  email: string;
  role: string;
}): Promise<boolean> {
  if (user.role === 'admin' || user.role === 'support' || user.role === 'apptester') {
    return true;
  }
  const emp = await findEmployeeForUser(user.id, user.email).catch(() => null);
  return Boolean(emp && emp.status !== 'offboarded');
}

export async function ensureHrmSeeded(adminUser?: { id: number; email: string; displayName?: string | null }): Promise<void> {
  const existing = await db.select().from(hrEmployees).limit(1);
  if (existing.length > 0) return;

  const email = (adminUser?.email || 'sashadab06@gmail.com').trim().toLowerCase();
  await db
    .insert(hrEmployees)
    .values({
      userId: adminUser?.id ?? null,
      employeeCode: 'EMP-001',
      fullName: adminUser?.displayName || 'Shafin Ahmed (Founder & Admin)',
      email,
      jobTitle: 'Founder & Chief Platform Administrator',
      department: 'Executive & Operations',
      employmentType: 'full_time',
      workLocation: 'remote',
      baseSalaryUsd: 0,
      startDate: new Date().toISOString().slice(0, 10),
      status: 'active',
      managerEmail: email,
      notes: 'Primary organization owner and administrator.',
    })
    .onConflictDoNothing();
}

export async function getHrmOverview(caller: {
  id: number;
  email: string;
  role: string;
  displayName?: string | null;
}): Promise<HrmOverviewDto> {
  if (caller.role === 'admin') {
    await ensureHrmSeeded({ id: caller.id, email: caller.email, displayName: caller.displayName }).catch(
      () => {}
    );
  }
  const currentEmployee = await findEmployeeForUser(caller.id, caller.email);

  if (caller.role === 'admin') {
    const [employees, attendance, leaves, payrolls, reviews] = await Promise.all([
      db.select().from(hrEmployees).orderBy(hrEmployees.employeeCode),
      db.select().from(hrAttendanceLogs).orderBy(desc(hrAttendanceLogs.clockInAt)).limit(120),
      db.select().from(hrLeaveRequests).orderBy(desc(hrLeaveRequests.createdAt)).limit(100),
      db.select().from(hrPayrollRuns).orderBy(desc(hrPayrollRuns.periodMonth), desc(hrPayrollRuns.id)).limit(120),
      db.select().from(hrPerformanceReviews).orderBy(desc(hrPerformanceReviews.createdAt)).limit(100),
    ]);
    return {
      currentEmployee,
      employees: employees.map(serializeEmployee),
      attendance: attendance.map(serializeAttendance),
      leaveRequests: leaves.map(serializeLeave),
      payrollRuns: payrolls.map(serializePayroll),
      reviews: reviews.map(serializeReview),
    };
  }

  // Non-admin staff see the employee directory (without salary/notes), plus their own logs/leaves/payrolls/reviews
  const allEmployees = await db.select().from(hrEmployees).orderBy(hrEmployees.employeeCode);
  const sanitizedEmployees = allEmployees.map((e) => ({
    ...serializeEmployee(e),
    baseSalaryUsd: currentEmployee && e.id === currentEmployee.id ? e.baseSalaryUsd : 0,
    notes: currentEmployee && e.id === currentEmployee.id ? e.notes : '',
  }));

  if (!currentEmployee) {
    return {
      currentEmployee: null,
      employees: sanitizedEmployees,
      attendance: [],
      leaveRequests: [],
      payrollRuns: [],
      reviews: [],
    };
  }

  const [attendance, leaves, payrolls, reviews] = await Promise.all([
    db
      .select()
      .from(hrAttendanceLogs)
      .where(eq(hrAttendanceLogs.employeeId, currentEmployee.id))
      .orderBy(desc(hrAttendanceLogs.clockInAt))
      .limit(60),
    db
      .select()
      .from(hrLeaveRequests)
      .where(eq(hrLeaveRequests.employeeId, currentEmployee.id))
      .orderBy(desc(hrLeaveRequests.createdAt))
      .limit(40),
    db
      .select()
      .from(hrPayrollRuns)
      .where(eq(hrPayrollRuns.employeeId, currentEmployee.id))
      .orderBy(desc(hrPayrollRuns.periodMonth))
      .limit(36),
    db
      .select()
      .from(hrPerformanceReviews)
      .where(eq(hrPerformanceReviews.employeeId, currentEmployee.id))
      .orderBy(desc(hrPerformanceReviews.createdAt))
      .limit(24),
  ]);

  return {
    currentEmployee,
    employees: sanitizedEmployees,
    attendance: attendance.map(serializeAttendance),
    leaveRequests: leaves.map(serializeLeave),
    payrollRuns: payrolls.map(serializePayroll),
    reviews: reviews.map(serializeReview),
  };
}

export async function createOrUpdateHrEmployee(input: {
  id?: number;
  fullName: string;
  email: string;
  jobTitle: string;
  department?: string;
  employmentType?: EmploymentType;
  workLocation?: WorkMode;
  baseSalaryUsd?: number;
  startDate?: string;
  status?: EmployeeStatus;
  managerEmail?: string;
  notes?: string;
}): Promise<HrEmployeeDto> {
  const cleanEmail = input.email.trim().toLowerCase();
  const [matchedUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, cleanEmail))
    .limit(1);

  if (input.id) {
    const [updated] = await db
      .update(hrEmployees)
      .set({
        userId: matchedUser?.id ?? null,
        fullName: input.fullName.trim(),
        email: cleanEmail,
        jobTitle: input.jobTitle.trim(),
        department: (input.department || 'Operations').trim(),
        employmentType: input.employmentType || 'full_time',
        workLocation: input.workLocation || 'remote',
        baseSalaryUsd: Number(input.baseSalaryUsd || 0),
        startDate: input.startDate || new Date().toISOString().slice(0, 10),
        status: input.status || 'active',
        managerEmail: (input.managerEmail || '').trim(),
        notes: (input.notes || '').trim(),
        updatedAt: new Date(),
      })
      .where(eq(hrEmployees.id, input.id))
      .returning();
    return serializeEmployee(updated);
  }

  const all = await db.select({ id: hrEmployees.id }).from(hrEmployees);
  const code = `EMP-${String(all.length + 1).padStart(3, '0')}`;
  const [inserted] = await db
    .insert(hrEmployees)
    .values({
      userId: matchedUser?.id ?? null,
      employeeCode: code,
      fullName: input.fullName.trim(),
      email: cleanEmail,
      jobTitle: input.jobTitle.trim(),
      department: (input.department || 'Operations').trim(),
      employmentType: input.employmentType || 'full_time',
      workLocation: input.workLocation || 'remote',
      baseSalaryUsd: Number(input.baseSalaryUsd || 0),
      startDate: input.startDate || new Date().toISOString().slice(0, 10),
      status: input.status || 'active',
      managerEmail: (input.managerEmail || '').trim(),
      notes: (input.notes || '').trim(),
    })
    .returning();
  return serializeEmployee(inserted);
}

export async function deleteHrEmployee(id: number): Promise<void> {
  await db.delete(hrEmployees).where(eq(hrEmployees.id, id));
}

export async function clockInEmployee(input: {
  employee: HrEmployeeDto;
  workMode?: WorkMode;
  note?: string;
}): Promise<HrAttendanceLogDto> {
  const [openLog] = await db
    .select()
    .from(hrAttendanceLogs)
    .where(and(eq(hrAttendanceLogs.employeeId, input.employee.id), isNull(hrAttendanceLogs.clockOutAt)))
    .limit(1);
  if (openLog) {
    throw new Error('You already have an active shift clocked in. Clock out first.');
  }
  const now = new Date();
  const [inserted] = await db
    .insert(hrAttendanceLogs)
    .values({
      employeeId: input.employee.id,
      employeeEmail: input.employee.email,
      workDate: now.toISOString().slice(0, 10),
      clockInAt: now,
      workMode: input.workMode || input.employee.workLocation || 'remote',
      note: (input.note || '').trim(),
      hoursWorked: 0,
    })
    .returning();
  return serializeAttendance(inserted);
}

export async function clockOutEmployee(employeeId: number, note?: string): Promise<HrAttendanceLogDto> {
  const [openLog] = await db
    .select()
    .from(hrAttendanceLogs)
    .where(and(eq(hrAttendanceLogs.employeeId, employeeId), isNull(hrAttendanceLogs.clockOutAt)))
    .orderBy(desc(hrAttendanceLogs.clockInAt))
    .limit(1);
  if (!openLog) {
    throw new Error('No active shift is currently clocked in.');
  }
  const now = new Date();
  const hoursWorked = computeHoursWorked(openLog.clockInAt, now);
  const [updated] = await db
    .update(hrAttendanceLogs)
    .set({
      clockOutAt: now,
      hoursWorked,
      note: note ? `${openLog.note ? openLog.note + ' · ' : ''}${note.trim()}` : openLog.note,
    })
    .where(eq(hrAttendanceLogs.id, openLog.id))
    .returning();
  return serializeAttendance(updated);
}

export async function submitLeaveRequest(input: {
  employee: HrEmployeeDto;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  reason?: string;
}): Promise<HrLeaveRequestDto> {
  const s = new Date(input.startDate).getTime();
  const e = new Date(input.endDate).getTime();
  const daysCount =
    Number.isFinite(s) && Number.isFinite(e) && e >= s
      ? Math.max(1, Math.round((e - s) / 86_400_000) + 1)
      : 1;
  const [row] = await db
    .insert(hrLeaveRequests)
    .values({
      employeeId: input.employee.id,
      employeeEmail: input.employee.email,
      employeeName: input.employee.fullName,
      leaveType: input.leaveType,
      startDate: input.startDate,
      endDate: input.endDate,
      daysCount,
      reason: (input.reason || '').trim(),
      status: 'pending',
    })
    .returning();
  return serializeLeave(row);
}

export async function reviewLeaveRequest(input: {
  id: number;
  decision: 'approved' | 'rejected';
  reviewerEmail: string;
  reviewNote?: string;
}): Promise<HrLeaveRequestDto | null> {
  const [updated] = await db
    .update(hrLeaveRequests)
    .set({
      status: input.decision,
      reviewedByEmail: input.reviewerEmail,
      reviewNote: (input.reviewNote || '').trim(),
      reviewedAt: new Date(),
    })
    .where(eq(hrLeaveRequests.id, input.id))
    .returning();
  return updated ? serializeLeave(updated) : null;
}

export async function createPayrollRun(input: {
  employeeId: number;
  periodMonth: string;
  basePayUsd?: number;
  bonusUsd?: number;
  deductionsUsd?: number;
  status?: PayrollStatus;
  paymentRef?: string;
}): Promise<HrPayrollRunDto> {
  const [emp] = await db
    .select()
    .from(hrEmployees)
    .where(eq(hrEmployees.id, input.employeeId))
    .limit(1);
  if (!emp) throw new Error('Employee not found');

  const basePay = input.basePayUsd !== undefined ? Number(input.basePayUsd) : emp.baseSalaryUsd;
  const bonus = Number(input.bonusUsd || 0);
  const deductions = Number(input.deductionsUsd || 0);
  const netPay = computeNetPayUsd(basePay, bonus, deductions);
  const status = input.status || 'draft';

  const [row] = await db
    .insert(hrPayrollRuns)
    .values({
      employeeId: emp.id,
      employeeEmail: emp.email,
      employeeName: emp.fullName,
      periodMonth: input.periodMonth.trim(),
      basePayUsd: basePay,
      bonusUsd: bonus,
      deductionsUsd: deductions,
      netPayUsd: netPay,
      status,
      paymentRef: (input.paymentRef || '').trim(),
      paidAt: status === 'paid' ? new Date() : null,
    })
    .returning();
  return serializePayroll(row);
}

export async function updatePayrollStatus(input: {
  id: number;
  status: PayrollStatus;
  paymentRef?: string;
}): Promise<HrPayrollRunDto | null> {
  const [existing] = await db
    .select()
    .from(hrPayrollRuns)
    .where(eq(hrPayrollRuns.id, input.id))
    .limit(1);
  if (!existing) return null;
  const [updated] = await db
    .update(hrPayrollRuns)
    .set({
      status: input.status,
      paymentRef:
        input.paymentRef !== undefined ? input.paymentRef.trim() : existing.paymentRef,
      paidAt: input.status === 'paid' ? existing.paidAt || new Date() : null,
    })
    .where(eq(hrPayrollRuns.id, input.id))
    .returning();
  return serializePayroll(updated);
}

export async function createPerformanceReview(input: {
  employeeId: number;
  reviewerEmail: string;
  reviewPeriod: string;
  rating: number;
  strengths?: string;
  improvements?: string;
  goalsNextPeriod?: string;
  status?: ReviewStatus;
}): Promise<HrPerformanceReviewDto> {
  const [emp] = await db
    .select()
    .from(hrEmployees)
    .where(eq(hrEmployees.id, input.employeeId))
    .limit(1);
  if (!emp) throw new Error('Employee not found');

  const safeRating = Math.max(1, Math.min(5, Math.round(Number(input.rating || 4))));
  const [row] = await db
    .insert(hrPerformanceReviews)
    .values({
      employeeId: emp.id,
      employeeEmail: emp.email,
      employeeName: emp.fullName,
      reviewerEmail: input.reviewerEmail,
      reviewPeriod: input.reviewPeriod.trim(),
      rating: safeRating,
      strengths: (input.strengths || '').trim(),
      improvements: (input.improvements || '').trim(),
      goalsNextPeriod: (input.goalsNextPeriod || '').trim(),
      status: input.status || 'shared',
    })
    .returning();
  return serializeReview(row);
}
