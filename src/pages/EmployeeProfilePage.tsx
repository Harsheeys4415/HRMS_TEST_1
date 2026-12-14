import React, { useMemo, useState } from 'react';
import { Briefcase, Calendar, Mail, MapPin, Phone, ShieldCheck } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Avatar } from '../components/Avatar';
import { Layout } from '../components/Layout';
import { useApp } from '../context/AppContext';
import { formatMinutesToHours, formatReadableDate, formatTimestampIST, getTodayIST } from '../utils/istDate';

type ProfileTab = 'overview' | 'personal' | 'work' | 'journey' | 'attendance' | 'leave' | 'activity';

export const EmployeeProfilePage: React.FC = () => {
  const { employeeId } = useParams<{ employeeId?: string }>();
  const {
    employees,
    workspaces,
    shifts,
    careerMilestones,
    currentEmployee,
    isPcAdmin,
    isFounderAdmin,
    attendance,
    leaveBalances,
    leaveApplications,
    leaveTransactions,
    auditLogs,
  } = useApp();

  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');
  const isElevated = isPcAdmin || isFounderAdmin;
  const today = getTodayIST();

  const employee = useMemo(() => {
    if (!employeeId) return currentEmployee;
    const found = employees.find((e) => e.employeeId === employeeId);
    if (!found) return currentEmployee || null;
    if (isElevated || found.employeeId === currentEmployee?.employeeId || found.reportingManagerId === currentEmployee?.employeeId) {
      return found;
    }
    return found;
  }, [employeeId, employees, currentEmployee, isElevated]);

  // Privacy check for Career Journey & sensitive tabs (Spec Section 6)
  const isAncestorManager = useMemo(() => {
    if (!employee || !currentEmployee) return false;
    let cursor = employee.reportingManagerId;
    const visited = new Set<string>();
    while (cursor && !visited.has(cursor)) {
      if (cursor === currentEmployee.employeeId) return true;
      visited.add(cursor);
      cursor = employees.find((e) => e.employeeId === cursor)?.reportingManagerId;
    }
    return false;
  }, [employee, currentEmployee, employees]);

  const canViewJourneyAndPrivate = Boolean(
    isElevated || (employee && currentEmployee && employee.employeeId === currentEmployee.employeeId) || isAncestorManager
  );

  const empWorkspace = useMemo(
    () => (employee ? workspaces.find((w) => w.id === employee.workspaceId) : undefined),
    [employee, workspaces]
  );
  const empShift = useMemo(
    () => (employee ? shifts.find((s) => s.id === employee.shiftId) : undefined),
    [employee, shifts]
  );

  const empMilestones = useMemo(
    () =>
      employee
        ? careerMilestones
            .filter((m) => m.employeeId === employee.employeeId)
            .sort((a, b) => b.date.localeCompare(a.date))
        : [],
    [careerMilestones, employee]
  );

  const empAttendance = useMemo(
    () => (employee ? attendance.filter((a) => a.employeeId === employee.employeeId) : []),
    [attendance, employee]
  );

  const workingRecords = empAttendance.filter((a) => a.status !== 'Weekly Off' && a.status !== 'Holiday');
  const onsiteDays = workingRecords.filter((a) => (a.workLocation === 'WFO' || a.workLocation === 'ON_SITE') && (a.status === 'Present' || a.status === 'Half Day')).length;
  const remoteDays = workingRecords.filter((a) => a.workLocation === 'WFH' && (a.status === 'Present' || a.status === 'Half Day')).length;
  const leaveDaysTaken = workingRecords.filter((a) => a.status === 'On Leave').length;
  const presentDays = workingRecords.filter((a) => a.status === 'Present' || a.status === 'Half Day').length;
  const attendanceRate = workingRecords.length > 0 ? Math.round((presentDays / workingRecords.length) * 100) : 100;

  const todayRecord = empAttendance.find((a) => a.date === today);
  const balance = employee ? leaveBalances[employee.employeeId] : undefined;
  const empLeaveApps = useMemo(
    () => (employee ? leaveApplications.filter((a) => a.employeeId === employee.employeeId) : []),
    [leaveApplications, employee]
  );
  const empTransactions = useMemo(
    () => (employee ? leaveTransactions.filter((t) => t.employeeId === employee.employeeId) : []),
    [leaveTransactions, employee]
  );
  const empAuditLogs = useMemo(
    () =>
      employee
        ? auditLogs.filter((l) => l.targetId.includes(employee.employeeId) || l.details.includes(employee.fullName))
        : [],
    [auditLogs, employee]
  );

  const chartData = useMemo(() => {
    const months = new Map<string, { present: number; total: number }>();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      months.set(ym, { present: 0, total: 0 });
    }
    for (const r of workingRecords) {
      const ym = r.date.slice(0, 7);
      const b = months.get(ym);
      if (!b) continue;
      b.total += 1;
      if (r.status === 'Present' || r.status === 'Half Day') b.present += 1;
    }
    return Array.from(months.entries()).map(([ym, b]) => ({
      month: new Date(`${ym}-01T12:00:00Z`).toLocaleDateString('en-IN', { month: 'short' }),
      rate: b.total > 0 ? Math.round((b.present / b.total) * 100) : 0,
    }));
  }, [workingRecords]);

  if (!employee) {
    return (
      <Layout title="Employee Profile" backTo={isElevated ? '/employees' : '/'}>
        <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl p-8 text-center">
          <p className="text-sm text-[#5B6352]">Employee profile not found or not yet linked to your account.</p>
        </div>
      </Layout>
    );
  }

  const tabs: Array<{ id: ProfileTab; label: string; show: boolean }> = [
    { id: 'overview', label: 'Overview', show: true },
    { id: 'work', label: 'Work & Workspace', show: true },
    { id: 'journey', label: 'Career Journey', show: canViewJourneyAndPrivate },
    { id: 'personal', label: 'Personal Info', show: canViewJourneyAndPrivate },
    { id: 'attendance', label: 'Attendance', show: canViewJourneyAndPrivate },
    { id: 'leave', label: 'Leave Ledger', show: canViewJourneyAndPrivate },
    { id: 'activity', label: 'Activity', show: isElevated },
  ];

  const statusCls =
    employee.employmentStatus === 'Active'
      ? 'bg-[#D8F3DC] text-[#1E4D33] border-[#74C69D]'
      : employee.employmentStatus === 'On Notice'
      ? 'bg-[#FFF3B0] text-[#7A4A10] border-[#F4A261]'
      : 'bg-[#F7F5EC] text-[#5B6352] border-[#DCE3D2]';

  return (
    <Layout
      title="Employee Profile"
      backTo={isElevated ? '/employees' : '/'}
      breadcrumbs={[
        { label: isElevated ? 'Directory' : 'Daily Patch', to: isElevated ? '/employees' : '/' },
        { label: employee.fullName },
      ]}
    >
      <div className="space-y-5">
        {/* Hero Card */}
        <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl overflow-hidden">
          <div className="h-24 bg-gradient-to-r from-[#E9EFDC] via-[#F7F5EC] to-[#D8F3DC]/60 dark:from-[#26301B] dark:via-[#20251C] dark:to-[#1E2B1F] border-b border-[#DCE3D2]" />

          <div className="px-6 pb-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-10 relative z-10">
              <div className="flex items-end gap-4">
                <Avatar src={employee.avatarUrl} name={employee.fullName} size="xl" className="ring-4 ring-white shadow-sm" />
                <div className="pb-1">
                  <h2 className="font-display text-lg font-extrabold">{employee.fullName}</h2>
                  <p className="text-xs text-[#5B6352] dark:text-[#A8B29D] mt-0.5">
                    <span className="font-mono-tabular">#{employee.employeeId}</span> · {employee.designation}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 self-start sm:self-center">
                {canViewJourneyAndPrivate && employee.probationStatus && (
                  <span className="px-2.5 py-1 rounded-md border border-[#DCE3D2] bg-[#F7F5EC] text-xs font-medium">
                    {employee.probationStatus}
                  </span>
                )}
                <span className={`px-2.5 py-1 rounded-md border text-xs font-semibold ${statusCls}`}>
                  {employee.employmentStatus}
                </span>
              </div>
            </div>

            {/* 4-column Metadata Strip */}
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="border border-[#DCE3D2] dark:border-[#30382B] rounded-xl px-3.5 py-2.5">
                <p className="text-[11px] text-[#5B6352]">Department</p>
                <p className="mt-1 text-xs font-semibold flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-[#6B8F3A]" />
                  {employee.department}
                </p>
              </div>
              <div className="border border-[#DCE3D2] dark:border-[#30382B] rounded-xl px-3.5 py-2.5">
                <p className="text-[11px] text-[#5B6352]">Workspace & Shift</p>
                <p className="mt-1 text-xs font-semibold flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#6B8F3A]" />
                  {empWorkspace?.name || 'Greenhouse'} · {empShift?.name || 'Standard'}
                </p>
              </div>
              <div className="border border-[#DCE3D2] dark:border-[#30382B] rounded-xl px-3.5 py-2.5">
                <p className="text-[11px] text-[#5B6352]">Company Email</p>
                <p className="mt-1 text-xs font-medium flex items-center gap-1.5 truncate">
                  <Mail className="w-3.5 h-3.5 text-[#5B6352] shrink-0" />
                  <span className="truncate">{employee.email}</span>
                </p>
              </div>
              <div className="border border-[#DCE3D2] dark:border-[#30382B] rounded-xl px-3.5 py-2.5">
                <p className="text-[11px] text-[#5B6352]">Phone</p>
                <p className="mt-1 text-xs font-medium font-mono-tabular flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-[#5B6352] shrink-0" />
                  {employee.phone || 'Not provided'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-xl p-1.5 flex items-center gap-1 overflow-x-auto">
          {tabs
            .filter((t) => t.show)
            .map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? 'bg-[#6B8F3A] text-white'
                    : 'text-[#5B6352] hover:bg-[#F7F5EC] dark:hover:bg-[#26301B]'
                }`}
              >
                {tab.label}
              </button>
            ))}
        </div>

        {/* Overview Tab */}
        {activeTab === 'overview' && (
          <div className="space-y-5">
            {canViewJourneyAndPrivate ? (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-xl p-4">
                    <p className="text-xs text-[#5B6352]">Office / On-site Days</p>
                    <p className="mt-1 font-display text-xl font-bold tabular-nums">{onsiteDays}</p>
                  </div>
                  <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-xl p-4">
                    <p className="text-xs text-[#5B6352]">Remote Days (WFH)</p>
                    <p className="mt-1 font-display text-xl font-bold tabular-nums">{remoteDays}</p>
                  </div>
                  <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-xl p-4">
                    <p className="text-xs text-[#5B6352]">Attendance Rate</p>
                    <p className="mt-1 font-display text-xl font-bold tabular-nums">{attendanceRate}%</p>
                  </div>
                  <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-xl p-4">
                    <p className="text-xs text-[#5B6352]">Leave Days Recorded</p>
                    <p className="mt-1 font-display text-xl font-bold tabular-nums">{leaveDaysTaken}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-7 bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-xl p-5">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="font-display text-sm font-bold">Attendance Trend</h3>
                      <span className="text-xs text-[#5B6352]">Last 6 Months</span>
                    </div>
                    <div className="h-56">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={chartData} margin={{ top: 10, right: 10, left: -24, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#DCE3D2" vertical={false} />
                          <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#5B6352' }} axisLine={false} tickLine={false} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#5B6352' }} axisLine={false} tickLine={false} />
                          <Tooltip />
                          <Bar dataKey="rate" name="Attendance %" fill="#6B8F3A" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="lg:col-span-5 bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-xl p-5 space-y-3 text-xs">
                    <h3 className="font-display text-sm font-bold">Today & Leave Summary</h3>
                    <div className="flex justify-between py-2 px-3 rounded-lg bg-[#F7F5EC] dark:bg-[#26301B]">
                      <span className="text-[#5B6352]">Today Status</span>
                      <span className="font-semibold">{todayRecord?.status || 'Not Checked In'}</span>
                    </div>
                    <div className="flex justify-between py-2 px-3 rounded-lg bg-[#F7F5EC] dark:bg-[#26301B]">
                      <span className="text-[#5B6352]">Sick / Casual (S/C) Available</span>
                      <span className="font-mono-tabular font-bold">{balance?.sickAvailable ?? 0}d</span>
                    </div>
                    <div className="flex justify-between py-2 px-3 rounded-lg bg-[#E9EFDC] dark:bg-[#26301B]">
                      <span className="text-[#5B6352]">Earned Leave (EL) Available</span>
                      <span className="font-mono-tabular font-bold">{balance?.earnedAvailable ?? 0}d</span>
                    </div>
                    {empLeaveApps.slice(0, 2).map((app) => (
                      <div key={app.id} className="pt-2 border-t border-[#DCE3D2] flex justify-between">
                        <span>{app.leaveCode} ({app.workingDays}d)</span>
                        <span className="font-semibold text-[#6B8F3A]">{app.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-xl p-6 text-xs text-[#5B6352] flex items-center gap-3">
                <ShieldCheck className="w-5 h-5 text-[#6B8F3A] shrink-0" />
                <span>
                  Career journey, probation status, leave balances, and personal details are private to the employee, their direct management chain, and P&C.
                </span>
              </div>
            )}
          </div>
        )}

        {activeTab === 'work' && (
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-xl p-6">
            <h3 className="font-display text-sm font-bold mb-4">Work & Workspace Information</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div>
                <p className="text-[#5B6352]">Employee ID</p>
                <p className="mt-1 font-mono-tabular font-semibold">{employee.employeeId}</p>
              </div>
              <div>
                <p className="text-[#5B6352]">Joining Date</p>
                <p className="mt-1 font-medium">{formatReadableDate(employee.joiningDate)}</p>
              </div>
              <div>
                <p className="text-[#5B6352]">Department</p>
                <p className="mt-1 font-medium">{employee.department}</p>
              </div>
              <div>
                <p className="text-[#5B6352]">Reporting Manager</p>
                <p className="mt-1 font-medium">{employee.reportingManager || 'Top-Level Founder'}</p>
              </div>
              <div>
                <p className="text-[#5B6352]">Workspace</p>
                <p className="mt-1 font-medium">
                  {empWorkspace?.name || 'Greenhouse'} ({empWorkspace?.type || 'Hybrid'})
                </p>
              </div>
              <div>
                <p className="text-[#5B6352]">Shift Window</p>
                <p className="mt-1 font-medium">
                  {empShift ? `${empShift.name} (${empShift.startTime}–${empShift.endTime})` : 'Standard'}
                </p>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'journey' && canViewJourneyAndPrivate && (
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold">Career Journey Timeline</h3>
              {employee.probationEndDate && (
                <span className="text-xs text-[#5B6352]">
                  Probation Ends: <span className="font-mono-tabular font-semibold">{formatReadableDate(employee.probationEndDate)}</span>
                </span>
              )}
            </div>
            {empMilestones.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#F7F5EC] text-xs text-[#5B6352]">
                Joined AgResearch Labs on {formatReadableDate(employee.joiningDate)} as {employee.designation}.
              </div>
            ) : (
              <div className="space-y-3">
                {empMilestones.map((m) => (
                  <div key={m.id} className="p-4 rounded-xl bg-[#F7F5EC] dark:bg-[#26301B] border border-[#DCE3D2] text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold">{m.title}</span>
                      <span className="font-mono-tabular text-[#5B6352]">{formatReadableDate(m.date)}</span>
                    </div>
                    <p className="text-[#5B6352] dark:text-[#A8B29D] mt-1">{m.detail}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'personal' && canViewJourneyAndPrivate && (
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-xl p-6">
            <h3 className="font-display text-sm font-bold mb-4">Personal Information</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div>
                <p className="text-[#5B6352]">Date of Birth</p>
                <p className="mt-1 font-medium">{employee.personalInfo?.dateOfBirth || 'Not provided'}</p>
              </div>
              <div>
                <p className="text-[#5B6352]">Gender</p>
                <p className="mt-1 font-medium">{employee.personalInfo?.gender || 'Not provided'}</p>
              </div>
              <div>
                <p className="text-[#5B6352]">Blood Group</p>
                <p className="mt-1 font-medium">{employee.personalInfo?.bloodGroup || 'Not provided'}</p>
              </div>
              <div>
                <p className="text-[#5B6352]">Emergency Contact</p>
                <p className="mt-1 font-medium">
                  {employee.personalInfo?.emergencyContactName || 'Not provided'}{' '}
                  {employee.personalInfo?.emergencyContactPhone ? `(${employee.personalInfo.emergencyContactPhone})` : ''}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[#5B6352]">Address</p>
                <p className="mt-1 font-medium">{employee.personalInfo?.address || 'Not provided'}</p>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'attendance' && canViewJourneyAndPrivate && (
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE3D2]">
              <h3 className="font-display text-sm font-bold">Attendance History</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F5EC] border-b border-[#DCE3D2] text-[#5B6352]">
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Check-in</th>
                    <th className="py-2.5 px-4">Check-out</th>
                    <th className="py-2.5 px-4">Hours</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Location</th>
                    <th className="py-2.5 px-4">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3D2]/60">
                  {empAttendance.slice(0, 30).map((r) => (
                    <tr key={`${r.employeeId}_${r.date}`}>
                      <td className="py-2.5 px-4 font-mono-tabular">{r.date}</td>
                      <td className="py-2.5 px-4 font-mono-tabular">{r.checkIn || '—'}</td>
                      <td className="py-2.5 px-4 font-mono-tabular">{r.checkOut || '—'}</td>
                      <td className="py-2.5 px-4 font-mono-tabular">{formatMinutesToHours(r.workingMinutes)}</td>
                      <td className="py-2.5 px-4 font-medium">{r.status}</td>
                      <td className="py-2.5 px-4">{r.workLocation}</td>
                      <td className="py-2.5 px-4 text-[#5B6352]">{r.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'leave' && canViewJourneyAndPrivate && (
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE3D2]">
              <h3 className="font-display text-sm font-bold">Leave Transaction Ledger</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F5EC] border-b border-[#DCE3D2] text-[#5B6352]">
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Type</th>
                    <th className="py-2.5 px-4">Transaction</th>
                    <th className="py-2.5 px-4">Credits</th>
                    <th className="py-2.5 px-4">Debits</th>
                    <th className="py-2.5 px-4">Balance After</th>
                    <th className="py-2.5 px-4">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3D2]/60">
                  {empTransactions.map((tx) => (
                    <tr key={tx.id || tx.periodKey}>
                      <td className="py-2.5 px-4 font-mono-tabular">{tx.date}</td>
                      <td className="py-2.5 px-4 font-medium">{tx.leaveCode}</td>
                      <td className="py-2.5 px-4">{tx.txType}</td>
                      <td className="py-2.5 px-4 font-mono-tabular text-[#1E4D33]">{tx.credits > 0 ? `+${tx.credits}` : '—'}</td>
                      <td className="py-2.5 px-4 font-mono-tabular text-[#A3251E]">{tx.debits > 0 ? `-${tx.debits}` : '—'}</td>
                      <td className="py-2.5 px-4 font-mono-tabular font-semibold">{tx.balanceAfter}</td>
                      <td className="py-2.5 px-4 text-[#5B6352]">{tx.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'activity' && isElevated && (
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-xl p-5">
            <h3 className="font-display text-sm font-bold mb-3">Activity History</h3>
            {empAuditLogs.length === 0 ? (
              <p className="text-xs text-[#5B6352]">No audit history entries found for this employee.</p>
            ) : (
              <div className="space-y-3 text-xs">
                {empAuditLogs.map((log) => (
                  <div key={log.id} className="pb-3 border-b border-[#DCE3D2]/60 last:border-0">
                    <p className="font-medium">{log.details}</p>
                    <p className="text-[11px] text-[#5B6352] mt-0.5">
                      {log.action} · {log.actorEmail} · {formatTimestampIST(log.timestamp)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Layout>
  );
};
