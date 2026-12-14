import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Download,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { ConfirmModal } from '../components/ConfirmModal';
import { Layout } from '../components/Layout';
import { useApp } from '../context/AppContext';
import { HalfDayPortion, LeaveApplication, LeaveCode } from '../types/hrms';
import { exportWorkbookToXlsx } from '../utils/exportUtils';
import { formatReadableDate } from '../utils/istDate';
import {
  calculateLeaveWorkingDays,
  computeHeldAndUsableBalance,
  findOverlappingLeave,
  findTeamLeaveOverlaps,
  getLeavePoolBucket,
  isHalfDayLeaveCode,
  validateMaxDaysBack,
} from '../utils/leaveEngine';
import { resolveEmployeeWorkspaceAndShift } from '../utils/workSchedule';

type LeaveTab = 'my_leaves' | 'team_queue' | 'proxies' | 'ledger';

export const LeaveManagementPage: React.FC = () => {
  const {
    currentEmployee,
    isPcAdmin,
    isFounderAdmin,
    isManager,
    canExportExcel,
    canApproveLeaveFor,
    employees,
    workspaces,
    shifts,
    holidays,
    companySchedule,
    companySettings,
    leaveTypes,
    leaveBalances,
    leaveApplications,
    leaveTransactions,
    managerProxies,
    getAuthoritativeIST,
    applyLeave,
    approveLeave,
    rejectLeave,
    cancelLeave,
    adjustLeaveBalance,
    triggerAccrualEngine,
    saveManagerProxy,
    logExportAudit,
  } = useApp();

  const [searchParams, setSearchParams] = useSearchParams();
  const isElevated = isPcAdmin || isFounderAdmin;
  const todayIST = getAuthoritativeIST().dateStr;
  const [activeTab, setActiveTab] = useState<LeaveTab>('my_leaves');

  // Apply Leave Modal State
  const [applyOpen, setApplyOpen] = useState(false);
  const [leaveCode, setLeaveCode] = useState<LeaveCode>('EL');
  const [startDate, setStartDate] = useState(todayIST);
  const [endDate, setEndDate] = useState(todayIST);
  const [halfDayPortion, setHalfDayPortion] = useState<HalfDayPortion>('First Half');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Reject / Cancel Modals
  const [rejectTarget, setRejectTarget] = useState<LeaveApplication | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [cancelTarget, setCancelTarget] = useState<LeaveApplication | null>(null);

  // Manager Proxy Modal
  const [proxyEmpId, setProxyEmpId] = useState('');
  const [proxyStart, setProxyStart] = useState(todayIST);
  const [proxyEnd, setProxyEnd] = useState(todayIST);

  // P&C Manual Balance Adjustment
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjEmpId, setAdjEmpId] = useState('');
  const [adjCode, setAdjCode] = useState<LeaveCode>('EL');
  const [adjDelta, setAdjDelta] = useState('1');
  const [adjReason, setAdjReason] = useState('');

  useEffect(() => {
    if (searchParams.get('apply') === '1') {
      setApplyOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const myBalanceRaw = currentEmployee ? leaveBalances[currentEmployee.employeeId] : undefined;
  const myUsable = useMemo(
    () =>
      currentEmployee
        ? computeHeldAndUsableBalance(myBalanceRaw, leaveApplications, currentEmployee.employeeId)
        : null,
    [currentEmployee, myBalanceRaw, leaveApplications]
  );

  const myShift = useMemo(() => {
    if (!currentEmployee) return undefined;
    return resolveEmployeeWorkspaceAndShift(currentEmployee, workspaces, shifts).shift;
  }, [currentEmployee, workspaces, shifts]);

  const isHalfSelected = isHalfDayLeaveCode(leaveCode);

  const calculatedWorkingDays = useMemo(() => {
    const effectiveEnd = isHalfSelected ? startDate : endDate;
    return calculateLeaveWorkingDays(
      startDate,
      effectiveEnd,
      isHalfSelected ? 'Half Day' : 'Full Day',
      holidays,
      myShift?.weeklyOffDays || companySchedule.weeklyOffDays,
      currentEmployee?.workspaceId,
      leaveCode
    );
  }, [startDate, endDate, isHalfSelected, holidays, myShift, companySchedule.weeklyOffDays, currentEmployee?.workspaceId, leaveCode]);

  const activeLeaveTypeOptions = useMemo(() => {
    return (Object.values(leaveTypes) as Array<(typeof leaveTypes)['EL']>).filter((lt) => lt.active);
  }, [leaveTypes]);

  const getOptionAvailability = (code: LeaveCode): { usable: number; sufficient: boolean; label: string } => {
    if (!myUsable) return { usable: 0, sufficient: false, label: '0 days left' };
    const pool = getLeavePoolBucket(code);
    if (pool === 'EL') {
      return {
        usable: myUsable.elUsable,
        sufficient: myUsable.elUsable >= Math.max(calculatedWorkingDays, isHalfDayLeaveCode(code) ? 0.5 : 1),
        label: `${myUsable.elUsable}d left`,
      };
    }
    if (pool === 'SC') {
      return {
        usable: myUsable.scUsable,
        sufficient: myUsable.scUsable >= Math.max(calculatedWorkingDays, isHalfDayLeaveCode(code) ? 0.5 : 1),
        label: `${myUsable.scUsable}d left`,
      };
    }
    if (pool === 'COMP_OFF') {
      return {
        usable: myUsable.compOffUsable,
        sufficient: myUsable.compOffUsable >= Math.max(calculatedWorkingDays, 0.5),
        label: `${myUsable.compOffUsable}d left`,
      };
    }
    if (pool === 'UNPAID') {
      return { usable: 999, sufficient: true, label: 'Unpaid' };
    }
    const fixed = leaveTypes[code]?.fixedAllowanceDays ?? 7;
    return { usable: fixed, sufficient: true, label: `${fixed}d allowance` };
  };

  const handleApplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!currentEmployee) return;

    const effectiveEnd = isHalfSelected ? startDate : endDate;
    if (startDate > effectiveEnd) {
      setFormError('End date must be on or after start date.');
      return;
    }

    const backErr = validateMaxDaysBack(startDate, todayIST, companySettings.maxLeaveDaysBack);
    if (backErr) {
      setFormError(backErr);
      return;
    }

    if (calculatedWorkingDays <= 0) {
      setFormError('Selected date range contains only holidays or weekly off days.');
      return;
    }

    const overlap = findOverlappingLeave(currentEmployee.employeeId, startDate, effectiveEnd, leaveApplications);
    if (overlap) {
      setFormError(`Overlaps with existing ${overlap.status} leave (${overlap.startDate} to ${overlap.endDate}).`);
      return;
    }

    const avail = getOptionAvailability(leaveCode);
    if (!avail.sufficient) {
      setFormError(`Insufficient ${leaveTypes[leaveCode].name} balance (${avail.usable} usable days left).`);
      return;
    }

    if (reason.trim().length < 4) {
      setFormError('Please provide a brief reason for your time off request.');
      return;
    }

    const mgr = employees.find((m) => m.employeeId === currentEmployee.reportingManagerId);
    const approverEmpId = mgr?.employeeId || 'EMP028';
    const approverEmp = employees.find((m) => m.employeeId === approverEmpId);

    setSubmitting(true);
    try {
      await applyLeave({
        employeeId: currentEmployee.employeeId,
        employeeName: currentEmployee.fullName,
        department: currentEmployee.department,
        applicantUid: currentEmployee.uid || 'demo',
        approverEmployeeId: approverEmp?.employeeId,
        approverName: approverEmp?.fullName || 'P&C Admin',
        approverUid: approverEmp?.uid,
        dottedNotifyEmployeeId: currentEmployee.dottedManagerId,
        leaveCode,
        startDate,
        endDate: effectiveEnd,
        durationType: isHalfSelected ? 'Half Day' : 'Full Day',
        halfDayPortion: isHalfSelected ? halfDayPortion : undefined,
        workingDays: calculatedWorkingDays,
        reason: reason.trim(),
      });
      setApplyOpen(false);
      setReason('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not submit leave request.');
    } finally {
      setSubmitting(false);
    }
  };

  const myApplications = useMemo(
    () =>
      currentEmployee
        ? leaveApplications.filter((a) => a.employeeId === currentEmployee.employeeId)
        : [],
    [currentEmployee, leaveApplications]
  );

  const teamQueue = useMemo(
    () => leaveApplications.filter((a) => a.status === 'Pending' && canApproveLeaveFor(a)),
    [leaveApplications, canApproveLeaveFor]
  );

  const teamAllHistory = useMemo(
    () =>
      leaveApplications.filter(
        (a) => isElevated || canApproveLeaveFor(a) || a.employeeId === currentEmployee?.employeeId
      ),
    [leaveApplications, isElevated, canApproveLeaveFor, currentEmployee]
  );

  const visibleLedger = useMemo(() => {
    if (isElevated) return leaveTransactions;
    if (!currentEmployee) return [];
    return leaveTransactions.filter((t) => t.employeeId === currentEmployee.employeeId);
  }, [isElevated, currentEmployee, leaveTransactions]);

  const myProxies = useMemo(() => {
    if (isElevated) return managerProxies;
    if (!currentEmployee) return [];
    return managerProxies.filter((p) => p.managerEmployeeId === currentEmployee.employeeId);
  }, [isElevated, currentEmployee, managerProxies]);

  const handleSaveProxy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentEmployee || !proxyEmpId) return;
    const proxyEmp = employees.find((emp) => emp.employeeId === proxyEmpId);
    if (!proxyEmp) return;
    await saveManagerProxy({
      id: `MPX-${Date.now().toString().slice(-6)}`,
      managerEmployeeId: currentEmployee.employeeId,
      managerName: currentEmployee.fullName,
      proxyEmployeeId: proxyEmp.employeeId,
      proxyName: proxyEmp.fullName,
      startDate: proxyStart,
      endDate: proxyEnd,
      active: true,
    });
    setProxyEmpId('');
  };

  const handleExportLeaveWorkbook = () => {
    if (!canExportExcel) return;
    exportWorkbookToXlsx({
      filename: `ARL_TimeOff_Register_${todayIST}.xlsx`,
      title: 'AgResearch Labs Time Off & Balance Report',
      sheets: [
        {
          sheetName: 'Applications',
          headers: ['Request ID', 'Employee', 'Department', 'Leave Type', 'Start Date', 'End Date', 'Days', 'Status', 'Reviewer'],
          rows: leaveApplications.map((a) => [
            a.id,
            a.employeeName,
            a.department,
            leaveTypes[a.leaveCode]?.name || a.leaveCode,
            a.startDate,
            a.endDate,
            a.workingDays,
            a.status,
            a.reviewerName || a.approverName || '—',
          ]),
        },
        {
          sheetName: 'Balances',
          headers: ['Employee ID', 'Name', 'Department', 'S/C Credited', 'S/C Used', 'S/C Available', 'EL Credited', 'EL Used', 'EL Available', 'Unpaid Used'],
          rows: employees.map((e) => {
            const b = leaveBalances[e.employeeId];
            return [
              e.employeeId,
              e.fullName,
              e.department,
              b?.sickCredited ?? 0,
              b?.sickUsed ?? 0,
              b?.sickAvailable ?? 0,
              b?.earnedCredited ?? 0,
              b?.earnedUsed ?? 0,
              b?.earnedAvailable ?? 0,
              b?.unpaidUsed ?? 0,
            ];
          }),
        },
      ],
      onExportAudit: logExportAudit,
    });
  };

  return (
    <Layout title="Time Off" breadcrumbs={[{ label: 'Leave Balances, Approvals & Ledger' }]}>
      <div className="space-y-5">
        {/* Top Balance Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-5">
            <p className="text-xs font-medium text-[#5B6352] dark:text-[#A8B29D]">Sick / Casual Leave (S/C)</p>
            <p className="mt-1.5 font-display text-3xl font-extrabold tabular-nums">
              {myUsable?.scUsable ?? 0} <span className="text-xs font-normal text-[#5B6352]">usable</span>
            </p>
            <p className="mt-1 text-[11px] text-[#5B6352] dark:text-[#A8B29D]">
              Credited: {myBalanceRaw?.sickCredited ?? 0} · Held: {myUsable?.scHeld ?? 0} · +1/mo (Dec 31 expiry)
            </p>
          </div>

          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-5">
            <p className="text-xs font-medium text-[#5B6352] dark:text-[#A8B29D]">Earned Leave (EL)</p>
            <p className="mt-1.5 font-display text-3xl font-extrabold tabular-nums">
              {myUsable?.elUsable ?? 0} <span className="text-xs font-normal text-[#5B6352]">usable</span>
            </p>
            <p className="mt-1 text-[11px] text-[#5B6352] dark:text-[#A8B29D]">
              Credited: {myBalanceRaw?.earnedCredited ?? 0} · Held: {myUsable?.elHeld ?? 0} · +1.5/mo (30d Dec 31 cap)
            </p>
          </div>

          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-5">
            <p className="text-xs font-medium text-[#5B6352] dark:text-[#A8B29D]">Special & Parental Allowances</p>
            <p className="mt-1.5 font-display text-lg font-bold">7d / 26w / 7d</p>
            <p className="mt-1 text-[11px] text-[#5B6352] dark:text-[#A8B29D]">
              Paternity (7 working days) · Maternity (26 wks) · Bereavement (7d)
            </p>
          </div>

          <div className="bg-[#E9EFDC]/65 dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-5 flex flex-col justify-between gap-3">
            <div>
              <p className="text-xs font-bold">Quick Actions</p>
              <p className="text-[11px] text-[#5B6352] dark:text-[#A8B29D] mt-0.5">
                {companySettings.maxLeaveDaysBack !== null && companySettings.maxLeaveDaysBack !== undefined
                  ? `Backdated limit: ${companySettings.maxLeaveDaysBack} calendar day(s)`
                  : 'Apply for full day, half day, or parental leave'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setApplyOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Apply Time Off
              </button>
              {isPcAdmin && (
                <button
                  type="button"
                  onClick={() => void triggerAccrualEngine()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-lg"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#6B8F3A]" />
                  Run Accruals
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Navigation Tabs & P&C Actions */}
        <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-xl p-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto">
            {[
              { id: 'my_leaves' as const, label: `My Requests (${myApplications.length})`, show: true },
              { id: 'team_queue' as const, label: `Approvals & Team (${teamQueue.length})`, show: isElevated || isManager || teamQueue.length > 0 },
              { id: 'proxies' as const, label: 'Approval Proxies', show: isElevated || isManager },
              { id: 'ledger' as const, label: 'Balance Ledger', show: true },
            ]
              .filter((t) => t.show)
              .map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'bg-[#6B8F3A] text-white'
                      : 'text-[#5B6352] dark:text-[#A8B29D] hover:bg-[#F7F5EC] dark:hover:bg-[#26301B]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
          </div>

          <div className="flex items-center gap-2">
            {isPcAdmin && (
              <button
                type="button"
                onClick={() => {
                  setAdjEmpId(employees[0]?.employeeId || '');
                  setAdjOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#DCE3D2] rounded-lg hover:bg-[#F7F5EC]"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#6B8F3A]" />
                Adjust Balance
              </button>
            )}
            {canExportExcel && (
              <button
                type="button"
                onClick={handleExportLeaveWorkbook}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Export .xlsx
              </button>
            )}
          </div>
        </div>

        {/* Tab 1: My Requests */}
        {activeTab === 'my_leaves' && (
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F5EC]/70 dark:bg-[#26301B]/60 border-b border-[#DCE3D2] text-[11px] uppercase text-[#5B6352]">
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Dates</th>
                    <th className="py-3 px-4">Days</th>
                    <th className="py-3 px-4">Approver</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3D2]/60 dark:divide-[#30382B]">
                  {myApplications.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-[#5B6352]">
                        No leave requests yet.
                      </td>
                    </tr>
                  ) : (
                    myApplications.map((app) => {
                      const canSelfCancel =
                        app.status === 'Pending' || (app.status === 'Approved' && app.startDate > todayIST);
                      return (
                        <tr key={app.id}>
                          <td className="py-3 px-4 font-semibold">
                            {leaveTypes[app.leaveCode]?.name || app.leaveCode}
                            {app.halfDayPortion && (
                              <span className="ml-1.5 text-[10px] text-[#5B6352]">({app.halfDayPortion})</span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular">
                            {formatReadableDate(app.startDate)}
                            {app.endDate !== app.startDate ? ` – ${formatReadableDate(app.endDate)}` : ''}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular font-semibold">{app.workingDays}d</td>
                          <td className="py-3 px-4 text-[#5B6352]">{app.reviewerName || app.approverName || '—'}</td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                                app.status === 'Approved'
                                  ? 'bg-[#D8F3DC] text-[#1E4D33] border-[#74C69D]'
                                  : app.status === 'Pending'
                                  ? 'bg-[#FFF3B0] text-[#7A4A10] border-[#F4A261]'
                                  : 'bg-[#F7F5EC] text-[#5B6352] border-[#DCE3D2]'
                              }`}
                            >
                              {app.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {canSelfCancel && (
                              <button
                                type="button"
                                onClick={() => setCancelTarget(app)}
                                className="px-2.5 py-1 text-[11px] font-medium text-[#A3251E] border border-[#F5C6C4] rounded-md hover:bg-[#FDF2F2]"
                              >
                                Cancel
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 2: Team Approvals & Overlap Alerts */}
        {activeTab === 'team_queue' && (
          <div className="space-y-4">
            <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#DCE3D2] flex items-center justify-between">
                <h3 className="font-display text-sm font-bold">Pending Leave Approvals ({teamQueue.length})</h3>
                <span className="text-[11px] text-[#5B6352]">Includes team overlap conflict checks</span>
              </div>
              {teamQueue.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#5B6352]">No pending leave requests in your queue.</div>
              ) : (
                <div className="divide-y divide-[#DCE3D2]/60 dark:divide-[#30382B]">
                  {teamQueue.map((app) => {
                    const empObj = employees.find((e) => e.employeeId === app.employeeId);
                    const overlaps = empObj
                      ? findTeamLeaveOverlaps(empObj, app.startDate, app.endDate, leaveApplications, employees, app.id)
                      : [];
                    return (
                      <div key={app.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold">{app.employeeName}</span>
                            <span className="text-[11px] text-[#5B6352]">({app.department})</span>
                            <span className="px-2 py-0.5 rounded bg-[#E9EFDC] text-[11px] font-semibold">
                              {leaveTypes[app.leaveCode]?.name || app.leaveCode} · {app.workingDays}d
                            </span>
                          </div>
                          <p className="text-xs font-mono-tabular text-[#5B6352]">
                            {app.startDate} to {app.endDate} — {app.reason}
                          </p>
                          {overlaps.length > 0 && (
                            <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FFF3B0] text-[#7A4A10] text-[11px] font-medium">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                Team Overlap: {overlaps.map((o) => `${o.employeeName} (${o.status})`).join(', ')}
                              </span>
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void approveLeave(app)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#6B8F3A] hover:bg-[#5A7B2F] text-white rounded-lg"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRejectTarget(app);
                              setRejectNote('');
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-[#F5C6C4] text-[#A3251E] rounded-lg hover:bg-[#FDF2F2]"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#DCE3D2]">
                <h3 className="font-display text-sm font-bold">Team Leave History</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F7F5EC] border-b border-[#DCE3D2] text-[#5B6352]">
                      <th className="py-2.5 px-4">Employee</th>
                      <th className="py-2.5 px-4">Type</th>
                      <th className="py-2.5 px-4">Dates</th>
                      <th className="py-2.5 px-4">Days</th>
                      <th className="py-2.5 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE3D2]/60">
                    {teamAllHistory.slice(0, 40).map((a) => (
                      <tr key={a.id}>
                        <td className="py-2.5 px-4 font-semibold">{a.employeeName}</td>
                        <td className="py-2.5 px-4">{a.leaveCode}</td>
                        <td className="py-2.5 px-4 font-mono-tabular">
                          {a.startDate} – {a.endDate}
                        </td>
                        <td className="py-2.5 px-4 font-mono-tabular">{a.workingDays}d</td>
                        <td className="py-2.5 px-4 font-medium">{a.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Manager Self-Service Approval Proxies */}
        {activeTab === 'proxies' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <form
              onSubmit={handleSaveProxy}
              className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-5 space-y-3 text-xs"
            >
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#6B8F3A]" />
                <h3 className="font-display text-sm font-bold">Delegate Approval Authority (Manager Proxy)</h3>
              </div>
              <p className="text-[#5B6352]">
                Designate a peer or colleague to approve your team’s Leave, Extra WFH, and Regularisation requests while you are away.
              </p>
              <div>
                <label className="block font-medium mb-1">Delegate Employee *</label>
                <select
                  required
                  value={proxyEmpId}
                  onChange={(e) => setProxyEmpId(e.target.value)}
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                >
                  <option value="">Select colleague...</option>
                  {employees
                    .filter((e) => e.employeeId !== currentEmployee?.employeeId && e.employmentStatus !== 'Inactive')
                    .map((e) => (
                      <option key={e.employeeId} value={e.employeeId}>
                        {e.fullName} ({e.designation})
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Start Date *</label>
                  <input
                    type="date"
                    required
                    value={proxyStart}
                    onChange={(e) => setProxyStart(e.target.value)}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">End Date *</label>
                  <input
                    type="date"
                    required
                    value={proxyEnd}
                    onChange={(e) => setProxyEnd(e.target.value)}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
              <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg">
                Activate Proxy Window
              </button>
            </form>

            <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-5 space-y-3 text-xs">
              <h3 className="font-display text-sm font-bold">Active & Past Proxies</h3>
              {myProxies.length === 0 ? (
                <p className="text-[#5B6352]">No proxy delegations configured.</p>
              ) : (
                <div className="space-y-2.5">
                  {myProxies.map((p) => (
                    <div key={p.id} className="p-3 rounded-xl bg-[#F7F5EC] dark:bg-[#26301B] border border-[#DCE3D2] flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold">
                          {p.managerName} → {p.proxyName}
                        </p>
                        <p className="font-mono-tabular text-[11px] text-[#5B6352]">
                          {p.startDate} to {p.endDate}
                        </p>
                      </div>
                      {p.active && (
                        <button
                          type="button"
                          onClick={() => void saveManagerProxy({ ...p, active: false })}
                          className="px-2.5 py-1 text-[11px] border border-[#F5C6C4] text-[#A3251E] rounded-md"
                        >
                          Deactivate
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 4: Balance Ledger */}
        {activeTab === 'ledger' && (
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F5EC] border-b border-[#DCE3D2] text-[#5B6352]">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Transaction</th>
                    <th className="py-3 px-4">Credits</th>
                    <th className="py-3 px-4">Debits</th>
                    <th className="py-3 px-4">After</th>
                    <th className="py-3 px-4">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3D2]/60">
                  {visibleLedger.slice(0, 120).map((tx) => (
                    <tr key={tx.id || tx.periodKey}>
                      <td className="py-2.5 px-4 font-mono-tabular">{tx.date}</td>
                      <td className="py-2.5 px-4 font-medium">{tx.employeeId}</td>
                      <td className="py-2.5 px-4 font-semibold">{tx.leaveCode}</td>
                      <td className="py-2.5 px-4">{tx.txType}</td>
                      <td className="py-2.5 px-4 font-mono-tabular text-[#1E4D33]">
                        {tx.credits > 0 ? `+${tx.credits}` : '—'}
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular text-[#A3251E]">
                        {tx.debits > 0 ? `-${tx.debits}` : '—'}
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular font-bold">{tx.balanceAfter}</td>
                      <td className="py-2.5 px-4 text-[#5B6352]">{tx.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Apply Leave Modal */}
      {applyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/45 p-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl shadow-xl max-w-md w-full p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3D2]">
              <h3 className="font-display text-sm font-bold flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#6B8F3A]" />
                Apply Time Off
              </h3>
              <button type="button" onClick={() => setApplyOpen(false)}>
                <X className="w-4 h-4 text-[#5B6352]" />
              </button>
            </div>
            <form onSubmit={handleApplySubmit} className="mt-4 space-y-3.5 text-xs">
              {formError && <div className="p-2.5 rounded-lg bg-[#FDF2F2] border border-[#F5C6C4] text-[#A3251E]">{formError}</div>}

              <div>
                <label className="block font-medium mb-1">Leave Type *</label>
                <select
                  value={leaveCode}
                  onChange={(e) => setLeaveCode(e.target.value as LeaveCode)}
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                >
                  {activeLeaveTypeOptions.map((lt) => {
                    const info = getOptionAvailability(lt.code);
                    return (
                      <option key={lt.code} value={lt.code} disabled={!info.sufficient}>
                        {lt.name} ({info.label}){!info.sufficient ? ' — Insufficient' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Start Date *</label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular"
                  />
                </div>
                {!isHalfSelected ? (
                  <div>
                    <label className="block font-medium mb-1">End Date *</label>
                    <input
                      type="date"
                      required
                      value={endDate}
                      min={startDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block font-medium mb-1">Half-Day Portion *</label>
                    <select
                      value={halfDayPortion}
                      onChange={(e) => setHalfDayPortion(e.target.value as HalfDayPortion)}
                      className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                    >
                      <option value="First Half">First Half</option>
                      <option value="Second Half">Second Half</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="p-2.5 rounded-lg bg-[#E9EFDC]/65 dark:bg-[#26301B] text-[11px] flex justify-between">
                <span>Working Days Counted:</span>
                <span className="font-mono-tabular font-bold">{calculatedWorkingDays} day(s)</span>
              </div>

              <div>
                <label className="block font-medium mb-1">Reason *</label>
                <textarea
                  rows={2}
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Share brief note for your reporting manager..."
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setApplyOpen(false)} className="px-4 py-2 border border-[#DCE3D2] rounded-lg">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg disabled:opacity-60"
                >
                  {submitting ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* P&C Balance Adjustment Modal */}
      {adjOpen && isPcAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/45 p-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl shadow-xl max-w-md w-full p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3D2]">
              <h3 className="font-display text-sm font-bold">Adjust Employee Leave Balance</h3>
              <button type="button" onClick={() => setAdjOpen(false)}>
                <X className="w-4 h-4 text-[#5B6352]" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const emp = employees.find((item) => item.employeeId === adjEmpId);
                if (!emp) return;
                await adjustLeaveBalance(emp, adjCode, Number(adjDelta), adjReason.trim() || 'P&C manual adjustment');
                setAdjOpen(false);
              }}
              className="mt-4 space-y-3 text-xs"
            >
              <div>
                <label className="block font-medium mb-1">Employee</label>
                <select
                  value={adjEmpId}
                  onChange={(e) => setAdjEmpId(e.target.value)}
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                >
                  {employees.map((e) => (
                    <option key={e.employeeId} value={e.employeeId}>
                      {e.fullName} ({e.employeeId})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Leave Pool</label>
                  <select
                    value={adjCode}
                    onChange={(e) => setAdjCode(e.target.value as LeaveCode)}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                  >
                    <option value="EL">Earned Leave (EL)</option>
                    <option value="SC">Sick / Casual (S/C)</option>
                    <option value="COMP_OFF">Comp Off</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Delta (+/- days)</label>
                  <input
                    type="number"
                    step="0.5"
                    required
                    value={adjDelta}
                    onChange={(e) => setAdjDelta(e.target.value)}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Audit Reason *</label>
                <input
                  type="text"
                  required
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="Carry-over correction or discrepancy penalty deduction..."
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setAdjOpen(false)} className="px-4 py-2 border border-[#DCE3D2] rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#6B8F3A] rounded-lg">
                  Apply Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reject Confirm Modal */}
      <ConfirmModal
        open={Boolean(rejectTarget)}
        title="Decline Leave Request"
        description={`Provide a brief note explaining why ${rejectTarget?.employeeName}'s leave is declined.`}
        confirmLabel="Decline Leave"
        tone="danger"
        onConfirm={async () => {
          if (rejectTarget) {
            await rejectLeave(rejectTarget, rejectNote.trim() || 'Declined by manager');
            setRejectTarget(null);
          }
        }}
        onCancel={() => setRejectTarget(null)}
      >
        <input
          type="text"
          value={rejectNote}
          onChange={(e) => setRejectNote(e.target.value)}
          placeholder="Optional note..."
          className="w-full px-3 py-2 text-xs border border-[#DCE3D2] rounded-lg"
        />
      </ConfirmModal>

      {/* Self Cancel Confirm Modal */}
      <ConfirmModal
        open={Boolean(cancelTarget)}
        title="Cancel Leave Request"
        description={
          cancelTarget?.status === 'Approved'
            ? `Cancel approved leave (${cancelTarget.startDate} to ${cancelTarget.endDate}) and auto-restore ${cancelTarget.workingDays} day(s) back to your balance?`
            : 'Withdraw this pending leave request and release held balance days?'
        }
        confirmLabel="Yes, Cancel Leave"
        tone="danger"
        onConfirm={async () => {
          if (cancelTarget) {
            await cancelLeave(cancelTarget);
            setCancelTarget(null);
          }
        }}
        onCancel={() => setCancelTarget(null)}
      />
    </Layout>
  );
};
