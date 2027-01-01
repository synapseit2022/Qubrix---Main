import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  CalendarDays,
  Check,
  Clock,
  DollarSign,
  FileSignature,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useAccessControl } from '../context/AccessControlContext.tsx';
import { siteFetch } from '../context/SiteAccessContext.tsx';
import { formatTimestamp } from '../utils/format.ts';
import {
  computeNetPayUsd,
  EmployeeStatus,
  EmploymentType,
  HrEmployeeDto,
  HrmOverviewDto,
  HrmSubTab,
  LeaveType,
  PayrollStatus,
  WorkMode,
} from '../types/operations.ts';

export interface HrmWorkspaceViewProps {
  activeSubTab: HrmSubTab;
  onWriteLetterForEmployee?: (employee: HrEmployeeDto) => void;
}

export const HrmWorkspaceView: React.FC<HrmWorkspaceViewProps> = ({
  activeSubTab,
  onWriteLetterForEmployee,
}) => {
  const { getToken } = useAuth();
  const { isAdmin } = useAccessControl();
  const [data, setData] = useState<HrmOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [empSearch, setEmpSearch] = useState('');

  // Add/Edit Employee Form
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [department, setDepartment] = useState('Operations');
  const [employmentType, setEmploymentType] = useState<EmploymentType>('full_time');
  const [workLocation, setWorkLocation] = useState<WorkMode>('remote');
  const [baseSalaryUsd, setBaseSalaryUsd] = useState('2500');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Attendance clock state
  const [attWorkMode, setAttWorkMode] = useState<WorkMode>('remote');
  const [attNote, setAttNote] = useState('');

  // Leave request form
  const [leaveType, setLeaveType] = useState<LeaveType>('pto');
  const [leaveStart, setLeaveStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveEnd, setLeaveEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveReason, setLeaveReason] = useState('');

  // Payroll form
  const [payEmployeeId, setPayEmployeeId] = useState<string>('');
  const [payMonth, setPayMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [payBase, setPayBase] = useState('2500');
  const [payBonus, setPayBonus] = useState('0');
  const [payDeductions, setPayDeductions] = useState('0');
  const [payRef, setPayRef] = useState('');

  // Review form
  const [revEmployeeId, setRevEmployeeId] = useState<string>('');
  const [revPeriod, setRevPeriod] = useState('Q2 2026');
  const [revRating, setRevRating] = useState('5');
  const [revStrengths, setRevStrengths] = useState('');
  const [revImprovements, setRevImprovements] = useState('');
  const [revGoals, setRevGoals] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/hrm/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load HRM workspace');
      const overview = json as HrmOverviewDto;
      setData(overview);
      if (overview.employees.length > 0) {
        const firstId = String(overview.employees[0].id);
        setPayEmployeeId((p) => p || firstId);
        setRevEmployeeId((p) => p || firstId);
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load HRM workspace.',
      });
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const apiCall = async (url: string, method: string, body?: unknown, successMsg?: string) => {
    setBusy(true);
    setNotice(null);
    try {
      const token = await getToken();
      const res = await siteFetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Operation failed');
      if (successMsg) setNotice({ type: 'ok', text: successMsg });
      await loadData();
      return json;
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Request failed.',
      });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return (data?.employees || []).filter((e) => {
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.jobTitle.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q)
      );
    });
  }, [data?.employees, empSearch]);

  const openShift = useMemo(
    () =>
      (data?.attendance || []).find(
        (a) =>
          data?.currentEmployee &&
          a.employeeId === data.currentEmployee.id &&
          a.clockOutAt === null
      ) || null,
    [data?.attendance, data?.currentEmployee]
  );

  const previewNetPay = computeNetPayUsd(
    Number(payBase || 0),
    Number(payBonus || 0),
    Number(payDeductions || 0)
  );

  const sectionHeading: Record<HrmSubTab, string> = {
    directory: 'Employee Directory & Onboarding',
    attendance: 'Attendance & Shift Time-Tracking',
    leave: 'Leave & Time-Off Requests',
    payroll: 'Payroll Runs & Compensation Ledger',
    reviews: 'Performance Reviews & Goals',
  };

  return (
    <div className="space-y-6">
      <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <Users className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
              <span>Human Resource Management</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {data?.employees.filter((e) => e.status === 'active').length ?? 0} active staff ·{' '}
                {data?.leaveRequests.filter((l) => l.status === 'pending').length ?? 0} pending leave
              </span>
            </div>
            <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-50 mt-0.5">
              {sectionHeading[activeSubTab]}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {activeSubTab === 'directory' && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={empSearch}
                  onChange={(e) => setEmpSearch(e.target.value)}
                  placeholder="Search staff..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] rounded-lg"
                />
              </div>
            )}
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-white/[0.03] text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </button>
          </div>
        </div>
      </section>

      {notice && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs flex items-center justify-between ${
            notice.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="underline ml-3">
            Dismiss
          </button>
        </div>
      )}

      {/* SUB-VIEW 1: EMPLOYEE DIRECTORY */}
      {activeSubTab === 'directory' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className={`${isAdmin ? 'lg:col-span-8' : 'lg:col-span-12'} p-5 rounded-xl qb-panel space-y-4`}>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Team Directory ({filteredEmployees.length})
            </h3>
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500">
                    <th className="py-2.5 px-3">ID</th>
                    <th className="py-2.5 px-3">Employee</th>
                    <th className="py-2.5 px-3">Role &amp; Dept</th>
                    <th className="py-2.5 px-3">Mode</th>
                    {isAdmin && <th className="py-2.5 px-3 text-right">Monthly Base</th>}
                    <th className="py-2.5 px-3">Status</th>
                    {isAdmin && <th className="py-2.5 px-3 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06] font-mono tabular-nums">
                  {filteredEmployees.map((emp) => (
                    <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                      <td className="py-2.5 px-3 text-sky-600 dark:text-sky-400 font-semibold">
                        {emp.employeeCode}
                      </td>
                      <td className="py-2.5 px-3 font-sans">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {emp.fullName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">{emp.email}</div>
                      </td>
                      <td className="py-2.5 px-3 font-sans">
                        <div className="text-slate-800 dark:text-slate-200">{emp.jobTitle}</div>
                        <div className="text-[11px] text-slate-500">
                          {emp.department} · {emp.employmentType.replace('_', ' ')}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 uppercase text-slate-500">{emp.workLocation}</td>
                      {isAdmin && (
                        <td className="py-2.5 px-3 text-right">
                          ${emp.baseSalaryUsd.toLocaleString()}
                        </td>
                      )}
                      <td className="py-2.5 px-3 uppercase">
                        <span
                          className={
                            emp.status === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : emp.status === 'on_leave'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }
                        >
                          {emp.status.replace('_', ' ')}
                        </span>
                      </td>
                      {isAdmin && (
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5 font-sans">
                            {onWriteLetterForEmployee && (
                              <button
                                type="button"
                                onClick={() => onWriteLetterForEmployee(emp)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-sky-500/35 bg-sky-500/10 text-[10px] font-medium text-sky-700 dark:text-sky-200 hover:bg-sky-500/20 whitespace-nowrap"
                                title="Write Appointment / Internship Letter"
                              >
                                <FileSignature className="w-3 h-3" />
                                Letter
                              </button>
                            )}
                            <select
                              value={emp.status}
                              onChange={(e) =>
                                apiCall('/api/hrm/employees', 'POST', {
                                  ...emp,
                                  status: e.target.value as EmployeeStatus,
                                })
                              }
                              className="px-1.5 py-1 text-[11px] rounded border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#06090F]"
                            >
                              <option value="active">Active</option>
                              <option value="on_leave">On Leave</option>
                              <option value="offboarded">Offboarded</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => apiCall(`/api/hrm/employees/${emp.id}`, 'DELETE')}
                              className="p-1 text-slate-400 hover:text-rose-500"
                              aria-label="Remove employee"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {isAdmin && (
            <section className="lg:col-span-4 p-5 rounded-xl qb-panel space-y-3 h-fit">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-emerald-500" />
                Onboard Team Member
              </h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiCall(
                    '/api/hrm/employees',
                    'POST',
                    {
                      fullName,
                      email,
                      jobTitle,
                      department,
                      employmentType,
                      workLocation,
                      baseSalaryUsd: Number(baseSalaryUsd || 0),
                      startDate,
                    },
                    'Employee added to directory.'
                  );
                  if (res) {
                    setFullName('');
                    setEmail('');
                    setJobTitle('');
                  }
                }}
                className="space-y-2.5 text-xs"
              >
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Work Email (links user account automatically)"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                />
                <input
                  type="text"
                  required
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="Job Title (e.g. Support Specialist)"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Department"
                    className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                  />
                  <select
                    value={employmentType}
                    onChange={(e) => setEmploymentType(e.target.value as EmploymentType)}
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                  >
                    <option value="full_time">Full Time</option>
                    <option value="part_time">Part Time</option>
                    <option value="contractor">Contractor</option>
                    <option value="intern">Intern</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={workLocation}
                    onChange={(e) => setWorkLocation(e.target.value as WorkMode)}
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                  >
                    <option value="remote">Remote</option>
                    <option value="hybrid">Hybrid</option>
                    <option value="onsite">Onsite</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    value={baseSalaryUsd}
                    onChange={(e) => setBaseSalaryUsd(e.target.value)}
                    placeholder="Base $"
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono"
                  />
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="px-2 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                >
                  Save Employee Profile
                </button>
              </form>
            </section>
          )}
        </div>
      )}

      {/* SUB-VIEW 2: ATTENDANCE & SHIFTS */}
      {activeSubTab === 'attendance' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-4 p-5 rounded-xl qb-panel space-y-4 h-fit">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Clock className="w-4 h-4 text-sky-500" />
              Shift Check-In / Check-Out
            </h3>
            {data?.currentEmployee ? (
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#080C14] border border-slate-200 dark:border-white/[0.08]">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {data.currentEmployee.fullName}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                    {data.currentEmployee.employeeCode} · {data.currentEmployee.department}
                  </div>
                  <div className="mt-2 font-mono text-[11px]">
                    {openShift ? (
                      <span className="text-emerald-600 dark:text-emerald-400">
                        ACTIVE SHIFT since {formatTimestamp(openShift.clockInAt)} ({openShift.workMode})
                      </span>
                    ) : (
                      <span className="text-slate-500">No active shift clocked in</span>
                    )}
                  </div>
                </div>
                {!openShift && (
                  <select
                    value={attWorkMode}
                    onChange={(e) => setAttWorkMode(e.target.value as WorkMode)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                  >
                    <option value="remote">Remote Shift</option>
                    <option value="hybrid">Hybrid Shift</option>
                    <option value="onsite">Onsite Shift</option>
                  </select>
                )}
                <input
                  type="text"
                  value={attNote}
                  onChange={(e) => setAttNote(e.target.value)}
                  placeholder="Shift note (optional)"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                />
                {!openShift ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const res = await apiCall(
                        '/api/hrm/attendance/clock-in',
                        'POST',
                        { workMode: attWorkMode, note: attNote },
                        'Shift clocked in.'
                      );
                      if (res) setAttNote('');
                    }}
                    className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                  >
                    Clock In Now
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const res = await apiCall(
                        '/api/hrm/attendance/clock-out',
                        'POST',
                        { note: attNote },
                        'Shift clocked out and hours logged.'
                      );
                      if (res) setAttNote('');
                    }}
                    className="w-full py-2.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold"
                  >
                    Clock Out &amp; Log Hours
                  </button>
                )}
              </div>
            ) : (
              <div className="text-xs text-slate-500">
                Link your account email in the Employee Directory to track shifts.
              </div>
            )}
          </section>

          <section className="lg:col-span-8 p-5 rounded-xl qb-panel space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Attendance Ledger ({data?.attendance.length ?? 0})
            </h3>
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Staff Email</th>
                    <th className="py-2.5 px-3">Clock In</th>
                    <th className="py-2.5 px-3">Clock Out</th>
                    <th className="py-2.5 px-3 text-right">Hours</th>
                    <th className="py-2.5 px-3">Mode</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06] font-mono tabular-nums">
                  {(data?.attendance || []).map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 px-3">{log.workDate}</td>
                      <td className="py-2.5 px-3 font-sans text-slate-800 dark:text-slate-200">
                        {log.employeeEmail}
                      </td>
                      <td className="py-2.5 px-3">{formatTimestamp(log.clockInAt)}</td>
                      <td className="py-2.5 px-3">
                        {log.clockOutAt ? formatTimestamp(log.clockOutAt) : 'ACTIVE'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold">
                        {log.hoursWorked.toFixed(2)}h
                      </td>
                      <td className="py-2.5 px-3 uppercase text-slate-500">{log.workMode}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* SUB-VIEW 3: LEAVE REQUESTS */}
      {activeSubTab === 'leave' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-4 p-5 rounded-xl qb-panel space-y-3 h-fit">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-sky-500" />
              Request Time Off
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiCall(
                  '/api/hrm/leave-requests',
                  'POST',
                  {
                    leaveType,
                    startDate: leaveStart,
                    endDate: leaveEnd,
                    reason: leaveReason,
                  },
                  'Leave request submitted for approval.'
                );
                if (res) setLeaveReason('');
              }}
              className="space-y-2.5 text-xs"
            >
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
              >
                <option value="pto">Paid Time Off (PTO)</option>
                <option value="sick">Sick / Medical Leave</option>
                <option value="unpaid">Unpaid Leave</option>
                <option value="parental">Parental Leave</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  required
                  value={leaveStart}
                  onChange={(e) => setLeaveStart(e.target.value)}
                  className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono"
                />
                <input
                  type="date"
                  required
                  value={leaveEnd}
                  onChange={(e) => setLeaveEnd(e.target.value)}
                  className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono"
                />
              </div>
              <textarea
                rows={3}
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                placeholder="Reason or handoff coverage notes..."
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
              />
              <button
                type="submit"
                disabled={busy || !data?.currentEmployee}
                className="w-full py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold disabled:opacity-40"
              >
                Submit Leave Request
              </button>
            </form>
          </section>

          <section className="lg:col-span-8 p-5 rounded-xl qb-panel space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Leave Approval Queue ({data?.leaveRequests.length ?? 0})
            </h3>
            <div className="space-y-2.5">
              {(data?.leaveRequests || []).length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">No leave requests recorded.</div>
              ) : (
                (data?.leaveRequests || []).map((lr) => (
                  <div
                    key={lr.id}
                    className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 font-mono">
                        <span className="font-sans font-semibold text-slate-900 dark:text-slate-100">
                          {lr.employeeName}
                        </span>
                        <span className="text-slate-500 uppercase">{lr.leaveType}</span>
                        <span className="text-slate-500 tabular-nums">
                          {lr.startDate} → {lr.endDate} ({lr.daysCount}d)
                        </span>
                      </div>
                      {lr.reason && <div className="text-slate-600 dark:text-slate-300">{lr.reason}</div>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono uppercase font-semibold ${
                          lr.status === 'approved'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : lr.status === 'rejected'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {lr.status}
                      </span>
                      {isAdmin && lr.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              apiCall(`/api/hrm/leave-requests/${lr.id}/review`, 'PATCH', {
                                decision: 'approved',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold"
                          >
                            <Check className="w-3 h-3" /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              apiCall(`/api/hrm/leave-requests/${lr.id}/review`, 'PATCH', {
                                decision: 'rejected',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 text-white font-semibold"
                          >
                            <X className="w-3 h-3" /> Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* SUB-VIEW 4: PAYROLL LEDGER */}
      {activeSubTab === 'payroll' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className={`${isAdmin ? 'lg:col-span-8' : 'lg:col-span-12'} p-5 rounded-xl qb-panel space-y-4`}>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-emerald-500" />
              Payroll Ledger ({data?.payrollRuns.length ?? 0})
            </h3>
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] text-slate-500">
                    <th className="py-2.5 px-3">Month</th>
                    <th className="py-2.5 px-3">Employee</th>
                    <th className="py-2.5 px-3 text-right">Base</th>
                    <th className="py-2.5 px-3 text-right">Bonus</th>
                    <th className="py-2.5 px-3 text-right">Deductions</th>
                    <th className="py-2.5 px-3 text-right">Net Pay</th>
                    <th className="py-2.5 px-3">Status</th>
                    {isAdmin && <th className="py-2.5 px-3 text-right">Update</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06] font-mono tabular-nums">
                  {(data?.payrollRuns || []).map((run) => (
                    <tr key={run.id}>
                      <td className="py-2.5 px-3">{run.periodMonth}</td>
                      <td className="py-2.5 px-3 font-sans font-semibold text-slate-900 dark:text-slate-100">
                        {run.employeeName}
                      </td>
                      <td className="py-2.5 px-3 text-right">${run.basePayUsd.toLocaleString()}</td>
                      <td className="py-2.5 px-3 text-right text-emerald-600 dark:text-emerald-400">
                        +${run.bonusUsd.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right text-rose-600 dark:text-rose-400">
                        -${run.deductionsUsd.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold">
                        ${run.netPayUsd.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 uppercase">{run.status}</td>
                      {isAdmin && (
                        <td className="py-2.5 px-3 text-right">
                          <select
                            value={run.status}
                            onChange={(e) =>
                              apiCall(`/api/hrm/payroll/${run.id}`, 'PATCH', {
                                status: e.target.value as PayrollStatus,
                              })
                            }
                            className="px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#06090F]"
                          >
                            <option value="draft">Draft</option>
                            <option value="approved">Approved</option>
                            <option value="paid">Paid</option>
                          </select>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {isAdmin && (
            <section className="lg:col-span-4 p-5 rounded-xl qb-panel space-y-3 h-fit">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Create Payroll Run
              </h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiCall(
                    '/api/hrm/payroll',
                    'POST',
                    {
                      employeeId: Number(payEmployeeId),
                      periodMonth: payMonth,
                      basePayUsd: Number(payBase || 0),
                      bonusUsd: Number(payBonus || 0),
                      deductionsUsd: Number(payDeductions || 0),
                      paymentRef: payRef,
                      status: 'approved',
                    },
                    'Payroll run recorded.'
                  );
                }}
                className="space-y-2.5 text-xs"
              >
                <select
                  value={payEmployeeId}
                  onChange={(e) => {
                    setPayEmployeeId(e.target.value);
                    const matched = data?.employees.find((x) => String(x.id) === e.target.value);
                    if (matched) setPayBase(String(matched.baseSalaryUsd));
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                >
                  {(data?.employees || []).map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.fullName} ({e.employeeCode})
                    </option>
                  ))}
                </select>
                <input
                  type="month"
                  value={payMonth}
                  onChange={(e) => setPayMonth(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    min="0"
                    value={payBase}
                    onChange={(e) => setPayBase(e.target.value)}
                    placeholder="Base $"
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono"
                  />
                  <input
                    type="number"
                    min="0"
                    value={payBonus}
                    onChange={(e) => setPayBonus(e.target.value)}
                    placeholder="Bonus $"
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono"
                  />
                  <input
                    type="number"
                    min="0"
                    value={payDeductions}
                    onChange={(e) => setPayDeductions(e.target.value)}
                    placeholder="Deduct $"
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono"
                  />
                </div>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Transfer / Tx Reference"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono"
                />
                <div className="flex items-center justify-between text-xs font-mono pt-1">
                  <span className="text-slate-500">Computed Net Pay:</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    ${previewNetPay.toLocaleString()}
                  </span>
                </div>
                <button
                  type="submit"
                  disabled={busy || !payEmployeeId}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Record Payroll Entry
                </button>
              </form>
            </section>
          )}
        </div>
      )}

      {/* SUB-VIEW 5: PERFORMANCE REVIEWS */}
      {activeSubTab === 'reviews' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className={`${isAdmin ? 'lg:col-span-8' : 'lg:col-span-12'} p-5 rounded-xl qb-panel space-y-4`}>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-500" />
              Performance Evaluations ({data?.reviews.length ?? 0})
            </h3>
            <div className="space-y-3">
              {(data?.reviews || []).length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  No performance reviews logged yet.
                </div>
              ) : (
                (data?.reviews || []).map((rev) => (
                  <div
                    key={rev.id}
                    className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#080C14] space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {rev.employeeName}
                        </span>
                        <span className="text-slate-500 ml-2 font-mono">
                          · {rev.reviewPeriod} · Reviewer: {rev.reviewerEmail}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400">
                        Rating {rev.rating}/5
                      </span>
                    </div>
                    {rev.strengths && (
                      <div className="text-slate-700 dark:text-slate-200">
                        <strong>Strengths:</strong> {rev.strengths}
                      </div>
                    )}
                    {rev.improvements && (
                      <div className="text-slate-600 dark:text-slate-300">
                        <strong>Focus Areas:</strong> {rev.improvements}
                      </div>
                    )}
                    {rev.goalsNextPeriod && (
                      <div className="text-slate-600 dark:text-slate-300">
                        <strong>Next Cycle Goals:</strong> {rev.goalsNextPeriod}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>

          {isAdmin && (
            <section className="lg:col-span-4 p-5 rounded-xl qb-panel space-y-3 h-fit">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Publish Performance Review
              </h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiCall(
                    '/api/hrm/reviews',
                    'POST',
                    {
                      employeeId: Number(revEmployeeId),
                      reviewPeriod: revPeriod,
                      rating: Number(revRating),
                      strengths: revStrengths,
                      improvements: revImprovements,
                      goalsNextPeriod: revGoals,
                    },
                    'Performance review published.'
                  );
                  if (res) {
                    setRevStrengths('');
                    setRevImprovements('');
                    setRevGoals('');
                  }
                }}
                className="space-y-2.5 text-xs"
              >
                <select
                  value={revEmployeeId}
                  onChange={(e) => setRevEmployeeId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                >
                  {(data?.employees || []).map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.fullName}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={revPeriod}
                    onChange={(e) => setRevPeriod(e.target.value)}
                    placeholder="Cycle (e.g. Q2 2026)"
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                  />
                  <select
                    value={revRating}
                    onChange={(e) => setRevRating(e.target.value)}
                    className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] font-mono"
                  >
                    <option value="5">5 / 5 Outstanding</option>
                    <option value="4">4 / 5 Exceeds</option>
                    <option value="3">3 / 5 Meets</option>
                    <option value="2">2 / 5 Developing</option>
                    <option value="1">1 / 5 Needs Action</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  value={revStrengths}
                  onChange={(e) => setRevStrengths(e.target.value)}
                  placeholder="Key strengths..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                />
                <textarea
                  rows={2}
                  value={revImprovements}
                  onChange={(e) => setRevImprovements(e.target.value)}
                  placeholder="Growth areas..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                />
                <textarea
                  rows={2}
                  value={revGoals}
                  onChange={(e) => setRevGoals(e.target.value)}
                  placeholder="Goals for next review period..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1]"
                />
                <button
                  type="submit"
                  disabled={busy || !revEmployeeId}
                  className="w-full py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold"
                >
                  Publish Review
                </button>
              </form>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
