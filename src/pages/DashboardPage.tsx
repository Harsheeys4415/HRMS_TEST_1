import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Clock3,
  Download,
  Home,
  Lock,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sprout,
  Unlock,
  X,
} from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { Layout } from '../components/Layout';
import { useApp } from '../context/AppContext';
import { computeEmployeeDiscrepancy, DISCREPANCY_SLAB_META } from '../utils/discrepancyEngine';
import { exportWorkbookToXlsx } from '../utils/exportUtils';
import { formatMonthLabel, formatReadableDate, getTimeIST } from '../utils/istDate';
import { computeHeldAndUsableBalance, findTeamLeaveOverlaps } from '../utils/leaveEngine';
import {
  computeRemainingUndoSeconds,
  isConvertedThursday,
  resolveEmployeeWorkspaceAndShift,
  resolveScheduledWorkLocation,
  resolveShiftCheckInWindowState,
} from '../utils/workSchedule';

export const DashboardPage: React.FC = () => {
  const {
    currentEmployee,
    isPcAdmin,
    isFounderAdmin,
    isFinanceAdmin,
    isManager,
    canExportExcel,
    canApproveForEmployee,
    canApproveLeaveFor,
    employees,
    workspaces,
    shifts,
    attendance,
    workLocationRecords,
    extraWfhRequests,
    regularisationRequests,
    monthReviews,
    leaveApplications,
    leaveBalances,
    companySchedule,
    employeeOverrides,
    holidays,
    companySettings,
    serverOffsetMs,
    getAuthoritativeIST,
    submitDailyPatchCheckIn,
    submitExtraWfhRequest,
    reviewExtraWfhRequest,
    submitRegularisationRequest,
    reviewRegularisationRequest,
    approveLeave,
    rejectLeave,
    saveLocationException,
    toggleMonthReviewLock,
    logExportAudit,
  } = useApp();

  const navigate = useNavigate();
  const [nowEpochMs, setNowEpochMs] = useState(() => Date.now() + serverOffsetMs);
  const [checkingIn, setCheckingIn] = useState(false);

  // Modals
  const [extraWfhModalOpen, setExtraWfhModalOpen] = useState(false);
  const [extraWfhDate, setExtraWfhDate] = useState(() => getAuthoritativeIST().dateStr);
  const [extraWfhReason, setExtraWfhReason] = useState('');

  const [regModalOpen, setRegModalOpen] = useState(false);
  const [regDate, setRegDate] = useState(() => getAuthoritativeIST().dateStr);
  const [regLocation, setRegLocation] = useState<'WFO' | 'WFH' | 'ON_SITE'>('WFO');
  const [regReason, setRegReason] = useState('');

  const [excuseTarget, setExcuseTarget] = useState<{ employeeId: string; employeeName: string } | null>(null);
  const [excuseDate, setExcuseDate] = useState(() => getAuthoritativeIST().dateStr);
  const [excuseLocation, setExcuseLocation] = useState<'WFH' | 'WFO'>('WFH');
  const [excuseReason, setExcuseReason] = useState('');

  // Report Filters
  const todayIST = getAuthoritativeIST().dateStr;
  const [reportMonth, setReportMonth] = useState(() => todayIST.slice(0, 7));
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [wsFilter, setWsFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    const t = window.setInterval(() => {
      setNowEpochMs(Date.now() + serverOffsetMs);
    }, 1000);
    return () => window.clearInterval(t);
  }, [serverOffsetMs]);

  if (isFinanceAdmin) {
    return <Navigate to="/launchpad" replace />;
  }

  const liveClockStr = useMemo(() => {
    const d = new Date(nowEpochMs);
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(d);
  }, [nowEpochMs]);

  const liveHHMM = useMemo(() => getTimeIST(new Date(nowEpochMs)), [nowEpochMs]);
  const currentMonth = todayIST.slice(0, 7);
  const isElevated = isPcAdmin || isFounderAdmin;
  const showComplianceTable = isElevated || isManager;

  const { workspace: myWorkspace, shift: myShift } = useMemo(
    () =>
      currentEmployee
        ? resolveEmployeeWorkspaceAndShift(currentEmployee, workspaces, shifts)
        : { workspace: undefined, shift: undefined },
    [currentEmployee, workspaces, shifts]
  );

  const todayScheduled = useMemo(() => {
    if (!currentEmployee) return 'WFO';
    return resolveScheduledWorkLocation(
      todayIST,
      companySchedule,
      employeeOverrides[currentEmployee.employeeId],
      holidays,
      myWorkspace,
      myShift
    );
  }, [currentEmployee, todayIST, companySchedule, employeeOverrides, holidays, myWorkspace, myShift]);

  const todayApprovedLeave = useMemo(() => {
    if (!currentEmployee) return undefined;
    return leaveApplications.find(
      (l) =>
        l.employeeId === currentEmployee.employeeId &&
        l.status === 'Approved' &&
        todayIST >= l.startDate &&
        todayIST <= l.endDate
    );
  }, [currentEmployee, leaveApplications, todayIST]);

  const todayAttendance = useMemo(() => {
    if (!currentEmployee) return undefined;
    return attendance.find((a) => a.employeeId === currentEmployee.employeeId && a.date === todayIST);
  }, [currentEmployee, attendance, todayIST]);

  const windowState = useMemo(
    () => resolveShiftCheckInWindowState(liveHHMM, myShift),
    [liveHHMM, myShift]
  );

  const undoSecondsLeft = useMemo(
    () =>
      computeRemainingUndoSeconds(
        todayAttendance?.checkInEpochMs,
        nowEpochMs,
        companySettings.undoWindowMinutes ?? 5
      ),
    [todayAttendance?.checkInEpochMs, nowEpochMs, companySettings.undoWindowMinutes]
  );

  const myCompliance = useMemo(() => {
    if (!currentEmployee) return null;
    return computeEmployeeDiscrepancy({
      employee: currentEmployee,
      month: currentMonth,
      todayIST,
      workLocationRecords,
      attendanceRecords: attendance,
      leaveApplications,
      extraWfhRequests,
      regularisationRequests,
      companySchedule,
      employeeOverride: employeeOverrides[currentEmployee.employeeId],
      holidays,
      workspaces,
      shifts,
      maxExtraWfhQuota: companySettings.monthlyExtraWfhLimit ?? 2,
      maxRegularisationQuota: companySettings.monthlyRegularisationLimit ?? 3,
    });
  }, [
    currentEmployee,
    currentMonth,
    todayIST,
    workLocationRecords,
    attendance,
    leaveApplications,
    extraWfhRequests,
    regularisationRequests,
    companySchedule,
    employeeOverrides,
    holidays,
    workspaces,
    shifts,
    companySettings,
  ]);

  const myLeaveBal = useMemo(() => {
    if (!currentEmployee) return null;
    return computeHeldAndUsableBalance(
      leaveBalances[currentEmployee.employeeId],
      leaveApplications,
      currentEmployee.employeeId
    );
  }, [currentEmployee, leaveBalances, leaveApplications]);

  // Pending Approvals Queue
  const pendingLeaves = useMemo(
    () => leaveApplications.filter((l) => l.status === 'Pending' && canApproveLeaveFor(l)),
    [leaveApplications, canApproveLeaveFor]
  );
  const pendingExtraWfh = useMemo(
    () => extraWfhRequests.filter((r) => r.status === 'Pending' && canApproveForEmployee(r.employeeId)),
    [extraWfhRequests, canApproveForEmployee]
  );
  const pendingRegularisations = useMemo(
    () => regularisationRequests.filter((r) => r.status === 'Pending' && canApproveForEmployee(r.employeeId)),
    [regularisationRequests, canApproveForEmployee]
  );

  // Team / Company Compliance Summaries
  const complianceSummaries = useMemo(() => {
    if (!showComplianceTable) return [];
    const activeEmployees = employees.filter((e) => {
      if (e.employmentStatus === 'Inactive') return false;
      if (isElevated) return true;
      return currentEmployee && e.reportingManagerId === currentEmployee.employeeId;
    });

    return activeEmployees.map((emp) =>
      computeEmployeeDiscrepancy({
        employee: emp,
        month: reportMonth,
        todayIST,
        workLocationRecords,
        attendanceRecords: attendance,
        leaveApplications,
        extraWfhRequests,
        regularisationRequests,
        companySchedule,
        employeeOverride: employeeOverrides[emp.employeeId],
        holidays,
        workspaces,
        shifts,
        maxExtraWfhQuota: companySettings.monthlyExtraWfhLimit ?? 2,
        maxRegularisationQuota: companySettings.monthlyRegularisationLimit ?? 3,
      })
    );
  }, [
    showComplianceTable,
    employees,
    isElevated,
    currentEmployee,
    reportMonth,
    todayIST,
    workLocationRecords,
    attendance,
    leaveApplications,
    extraWfhRequests,
    regularisationRequests,
    companySchedule,
    employeeOverrides,
    holidays,
    workspaces,
    shifts,
    companySettings,
  ]);

  const filteredSummaries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return complianceSummaries.filter((s) => {
      if (deptFilter !== 'ALL' && s.department !== deptFilter) return false;
      if (wsFilter !== 'ALL' && s.workspaceId !== wsFilter) return false;
      if (q && !s.employeeName.toLowerCase().includes(q) && !s.employeeId.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [complianceSummaries, deptFilter, wsFilter, searchTerm]);

  const slabCounts = useMemo(() => {
    const hybridOnly = filteredSummaries.filter((s) => s.workspaceType === 'Hybrid');
    return {
      compliant: hybridOnly.filter((s) => s.slabCode === 'COMPLIANT').length,
      slab1: hybridOnly.filter((s) => s.slabCode === 'SLAB_1').length,
      slab2: hybridOnly.filter((s) => s.slabCode === 'SLAB_2').length,
      slab3: hybridOnly.filter((s) => s.slabCode === 'SLAB_3').length,
    };
  }, [filteredSummaries]);

  const monthLockRecord = useMemo(
    () => monthReviews.find((r) => r.month === reportMonth),
    [monthReviews, reportMonth]
  );

  const departments = useMemo(
    () => Array.from(new Set(employees.map((e) => e.department).filter(Boolean))).sort(),
    [employees]
  );

  const handleCheckIn = async (loc: 'WFO' | 'WFH' | 'ON_SITE', isSwitch = false) => {
    setCheckingIn(true);
    try {
      await submitDailyPatchCheckIn(loc, isSwitch);
    } finally {
      setCheckingIn(false);
    }
  };

  const handleExtraWfhSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extraWfhDate || !extraWfhReason.trim()) return;
    await submitExtraWfhRequest(extraWfhDate, extraWfhReason.trim());
    setExtraWfhModalOpen(false);
    setExtraWfhReason('');
  };

  const handleRegSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regDate || !regReason.trim()) return;
    await submitRegularisationRequest(regDate, regLocation, regReason.trim());
    setRegModalOpen(false);
    setRegReason('');
  };

  const handleExcuseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!excuseTarget || !excuseReason.trim()) return;
    const emp = employees.find((item) => item.employeeId === excuseTarget.employeeId);
    if (!emp) return;
    await saveLocationException({
      employeeId: emp.employeeId,
      employeeName: emp.fullName,
      ownerUid: emp.uid,
      managerUid: emp.managerUid,
      date: excuseDate,
      scheduledLocation: 'WFO',
      actualLocation: excuseLocation,
      isException: true,
      exceptionReason: excuseReason.trim(),
    });
    setExcuseTarget(null);
    setExcuseReason('');
  };

  const handleExportComplianceXlsx = () => {
    if (!canExportExcel) return;
    exportWorkbookToXlsx({
      filename: `ARL_DailyPatch_Compliance_${reportMonth}.xlsx`,
      title: `Daily Patch Monthly Compliance (${reportMonth})`,
      sheets: [
        {
          sheetName: 'Monthly Compliance',
          headers: [
            'Employee ID',
            'Name',
            'Department',
            'Workspace',
            'Target Office Days',
            'Office Days Done',
            'Shortfall',
            'Extra WFH Used',
            'Regularisations',
            'Missed Check-ins',
            'Slab',
            'Penalty',
          ],
          rows: filteredSummaries.map((s) => [
            s.employeeId,
            s.employeeName,
            s.department,
            workspaces.find((w) => w.id === s.workspaceId)?.name || s.workspaceId,
            s.workspaceType === 'On-site' ? 'On-site' : s.targetOfficeDays,
            s.workspaceType === 'On-site' ? '—' : s.officeDaysDone,
            s.workspaceType === 'On-site' ? 0 : s.shortfall,
            `${s.approvedExtraWfh} / ${s.maxExtraWfhQuota}`,
            `${s.regularisationsUsed} / ${s.maxRegularisationQuota}`,
            s.missedCount,
            s.workspaceType === 'On-site' ? 'On-site' : s.tierLabel,
            s.workspaceType === 'On-site' ? 'None' : s.penaltyLabel,
          ]),
        },
      ],
      onExportAudit: logExportAudit,
    });
  };

  const isHybrid = myWorkspace?.type === 'Hybrid';
  const convertedThu = isHybrid && isConvertedThursday(todayIST);
  const isTodayOff = todayScheduled === 'Weekly Off' || todayScheduled === 'Holiday';
  const isTodayFullLeave = todayApprovedLeave?.durationType === 'Full Day';

  const undoMins = Math.floor(undoSecondsLeft / 60);
  const undoSecs = undoSecondsLeft % 60;

  return (
    <Layout title="The Daily Patch" breadcrumbs={[{ label: 'Check-In & Hybrid Compliance' }]}>
      <div className="space-y-6">
        {/* Top Row: Hero 1-Tap Check-In Card + Monthly Target & Time Off Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Hero 1-Tap Check-In */}
          <div className="lg:col-span-5 bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-[#5B6352] dark:text-[#A8B29D]">
                  <Clock3 className="w-3.5 h-3.5 text-[#6B8F3A]" />
                  <span>{formatReadableDate(todayIST)}</span>
                  <span>·</span>
                  <span className="font-mono-tabular font-semibold text-[#1E241B] dark:text-[#ECEDE4]">
                    {liveClockStr} IST
                  </span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#E9EFDC] dark:bg-[#26301B] text-[#1E241B] dark:text-[#ECEDE4]">
                  {myWorkspace?.name || 'Greenhouse'} · {myWorkspace?.type || 'Hybrid'}
                </span>
              </div>

              <div className="mt-4">
                <h2 className="font-display text-xl font-extrabold text-[#1E241B] dark:text-[#ECEDE4] tracking-tight">
                  Good {Number(liveHHMM.slice(0, 2)) < 12 ? 'morning' : Number(liveHHMM.slice(0, 2)) < 17 ? 'afternoon' : 'evening'},{' '}
                  {currentEmployee?.fullName.split(' ')[0] || 'Team'}
                </h2>
                <p className="text-xs text-[#5B6352] dark:text-[#A8B29D] mt-1">
                  Shift: <span className="font-medium text-[#1E241B] dark:text-[#ECEDE4]">{myShift?.name || 'Standard'}</span> · Window{' '}
                  <span className="font-mono-tabular">{windowState.opens}–{windowState.deadline} IST</span>
                  {isHybrid && (
                    <>
                      {' · '}Scheduled: <span className="font-semibold text-[#6B8F3A]">{todayScheduled}</span>
                      {convertedThu && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#FFF3B0] text-[#7A4A10] text-[10px] font-semibold">
                          Converted Thursday
                        </span>
                      )}
                    </>
                  )}
                </p>
              </div>
            </div>

            {/* Check-in State Body */}
            <div className="mt-5 pt-5 border-t border-[#DCE3D2] dark:border-[#30382B]">
              {isTodayFullLeave ? (
                <div className="p-4 rounded-xl bg-[#E9EFDC]/60 dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B] flex items-center gap-3">
                  <CalendarCheck2 className="w-5 h-5 text-[#6B8F3A] shrink-0" />
                  <div>
                    <p className="text-sm font-semibold">On Approved Leave Today</p>
                    <p className="text-xs text-[#5B6352] dark:text-[#A8B29D]">
                      {todayApprovedLeave?.startDate} to {todayApprovedLeave?.endDate}. No check-in required.
                    </p>
                  </div>
                </div>
              ) : isTodayOff ? (
                <div className="p-4 rounded-xl bg-[#F7F5EC] dark:bg-[#26301B]/60 border border-[#DCE3D2] dark:border-[#30382B] flex items-center gap-3">
                  <Sprout className="w-5 h-5 text-[#6B8F3A] shrink-0" />
                  <div>
                    <p className="text-sm font-semibold">Today is {todayScheduled}</p>
                    <p className="text-xs text-[#5B6352] dark:text-[#A8B29D]">Enjoy your off day — check-in is closed.</p>
                  </div>
                </div>
              ) : todayAttendance && todayAttendance.status === 'Present' ? (
                <div className="space-y-3">
                  <div className="p-4 rounded-xl bg-[#D8F3DC]/65 dark:bg-[#223526] border border-[#74C69D] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <CheckCircle2 className="w-5 h-5 text-[#1E4D33] dark:text-[#74C69D] shrink-0" />
                      <div>
                        <p className="text-sm font-bold text-[#1E4D33] dark:text-[#ECEDE4]">
                          Checked In · {todayAttendance.workLocation === 'WFO' ? 'Working From Office' : todayAttendance.workLocation === 'WFH' ? 'Working From Home' : 'On Site'}
                        </p>
                        <p className="text-xs text-[#1E4D33]/80 dark:text-[#A8B29D] font-mono-tabular">
                          Recorded at {todayAttendance.checkIn || liveHHMM} IST
                        </p>
                      </div>
                    </div>
                  </div>

                  {isHybrid && undoSecondsLeft > 0 && (
                    <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#F7F5EC] dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B] text-xs">
                      <span className="text-[#5B6352] dark:text-[#A8B29D]">
                        5-min switch window:{' '}
                        <span className="font-mono-tabular font-semibold text-[#1E241B] dark:text-[#ECEDE4]">
                          {String(undoMins).padStart(2, '0')}:{String(undoSecs).padStart(2, '0')}
                        </span>
                      </span>
                      <button
                        type="button"
                        disabled={checkingIn}
                        onClick={() =>
                          void handleCheckIn(todayAttendance.workLocation === 'WFO' ? 'WFH' : 'WFO', true)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#20251C] border border-[#DCE3D2] text-[#1E241B] dark:text-[#ECEDE4] font-semibold hover:bg-[#E9EFDC]"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Switch to {todayAttendance.workLocation === 'WFO' ? 'WFH' : 'WFO'}
                      </button>
                    </div>
                  )}
                </div>
              ) : windowState.status === 'BEFORE_OPEN' ? (
                <div className="p-4 rounded-xl bg-[#F7F5EC] dark:bg-[#26301B]/60 border border-[#DCE3D2] dark:border-[#30382B] text-xs text-[#5B6352] dark:text-[#A8B29D]">
                  Check-in opens at <span className="font-mono-tabular font-semibold text-[#1E241B] dark:text-[#ECEDE4]">{windowState.opens} IST</span> for your shift.
                </div>
              ) : windowState.status === 'PAST_DEADLINE' ? (
                <div className="p-4 rounded-xl bg-[#FDF2F2] dark:bg-[#3A1E1C] border border-[#F5C6C4] dark:border-[#632E2B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#A3251E] dark:text-[#F4A6A1]">
                      Missed check-in? Ask your manager to regularise.
                    </p>
                    <p className="text-[11px] text-[#5B6352] dark:text-[#A8B29D] mt-0.5">
                      Shift check-in deadline was {windowState.deadline} IST.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRegDate(todayIST);
                      setRegLocation(isHybrid ? 'WFO' : 'ON_SITE');
                      setRegModalOpen(true);
                    }}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-[#A3251E] hover:bg-[#8A1E18] rounded-lg whitespace-nowrap"
                  >
                    Request Regularisation
                  </button>
                </div>
              ) : isHybrid ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={checkingIn}
                    onClick={() => void handleCheckIn('WFO')}
                    className={`min-h-[52px] px-4 py-3 rounded-xl border text-left transition-all flex items-center gap-3 ${
                      todayScheduled === 'WFO'
                        ? 'bg-[#6B8F3A] border-[#6B8F3A] text-white hover:bg-[#5A7B2F]'
                        : 'bg-[#F7F5EC] dark:bg-[#26301B] border-[#DCE3D2] dark:border-[#30382B] text-[#1E241B] dark:text-[#ECEDE4] hover:border-[#6B8F3A]'
                    }`}
                  >
                    <Building2 className="w-5 h-5 shrink-0" />
                    <div>
                      <span className="block text-xs font-bold">Working From Office</span>
                      <span className="block text-[10px] opacity-85">
                        {todayScheduled === 'WFO' ? 'Scheduled today' : 'Counts toward WFO target'}
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={checkingIn}
                    onClick={() => void handleCheckIn('WFH')}
                    className={`min-h-[52px] px-4 py-3 rounded-xl border text-left transition-all flex items-center gap-3 ${
                      todayScheduled === 'WFH'
                        ? 'bg-[#6B8F3A] border-[#6B8F3A] text-white hover:bg-[#5A7B2F]'
                        : 'bg-[#F7F5EC] dark:bg-[#26301B] border-[#DCE3D2] dark:border-[#30382B] text-[#1E241B] dark:text-[#ECEDE4] hover:border-[#6B8F3A]'
                    }`}
                  >
                    <Home className="w-5 h-5 shrink-0" />
                    <div>
                      <span className="block text-xs font-bold">Working From Home</span>
                      <span className="block text-[10px] opacity-85">
                        {todayScheduled === 'WFH' ? 'Scheduled today' : 'Uses Extra WFH allowance'}
                      </span>
                    </div>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={checkingIn}
                  onClick={() => void handleCheckIn('ON_SITE')}
                  className="w-full min-h-[52px] px-5 py-3 rounded-xl bg-[#6B8F3A] hover:bg-[#5A7B2F] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <MapPin className="w-4 h-4" />
                  I’m on site ({myWorkspace?.name || 'Farm'})
                </button>
              )}
            </div>
          </div>

          {/* Personal Hybrid Compliance + Quotas + Time Off Combined Cards */}
          <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Monthly Compliance / Discrepancy Status Card */}
            <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#5B6352] dark:text-[#A8B29D] uppercase tracking-wider">
                    {isHybrid ? `Hybrid Target · ${formatMonthLabel(currentMonth)}` : 'On-site Attendance'}
                  </span>
                  {myCompliance && isHybrid && (
                    <span
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border"
                      style={{
                        backgroundColor: myCompliance.glowBgColor,
                        color: myCompliance.textColor,
                        borderColor: myCompliance.borderColor,
                      }}
                    >
                      {myCompliance.tierLabel}
                    </span>
                  )}
                </div>

                {myCompliance && isHybrid ? (
                  <>
                    <div className="mt-3 flex items-baseline gap-2">
                      <span className="font-display text-3xl font-extrabold tabular-nums">
                        {myCompliance.officeDaysDone}
                      </span>
                      <span className="text-sm text-[#5B6352] dark:text-[#A8B29D] tabular-nums">
                        of {myCompliance.targetOfficeDays} office days done
                      </span>
                    </div>
                    <div className="mt-3 h-2 w-full rounded-full bg-[#E9EFDC] dark:bg-[#26301B] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${
                            myCompliance.targetOfficeDays > 0
                              ? Math.min(100, Math.round((myCompliance.officeDaysDone / myCompliance.targetOfficeDays) * 100))
                              : 100
                          }%`,
                          backgroundColor: myCompliance.accentColor,
                        }}
                      />
                    </div>
                    <p className="mt-2.5 text-xs text-[#5B6352] dark:text-[#A8B29D]">
                      Shortfall: <span className="font-semibold text-[#1E241B] dark:text-[#ECEDE4] tabular-nums">{myCompliance.shortfall}</span> day(s)
                      {' · '}
                      <span>{myCompliance.penaltyLabel}</span>
                      {myCompliance.unapprovedShortDays > 0 && (
                        <span className="block text-[#9A5B12] mt-1 font-medium">
                          {myCompliance.unapprovedShortDays} day(s) flagged without approved Extra WFH request.
                        </span>
                      )}
                    </p>
                  </>
                ) : (
                  <div className="mt-4">
                    <p className="font-display text-xl font-bold">{myWorkspace?.name || 'On-site'}</p>
                    <p className="text-xs text-[#5B6352] dark:text-[#A8B29D] mt-1">
                      On-site workspace team members are exempt from Hybrid WFO/WFH discrepancy slabs.
                    </p>
                  </div>
                )}
              </div>

              <div className="mt-4 pt-4 border-t border-[#DCE3D2] dark:border-[#30382B] flex flex-wrap items-center justify-between gap-2 text-xs">
                {isHybrid && myCompliance && (
                  <button
                    type="button"
                    onClick={() => {
                      setExtraWfhDate(todayIST);
                      setExtraWfhModalOpen(true);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#F7F5EC] dark:bg-[#26301B] hover:bg-[#E9EFDC] border border-[#DCE3D2] dark:border-[#30382B] font-medium"
                  >
                    Extra WFH ({myCompliance.approvedExtraWfh}/{myCompliance.maxExtraWfhQuota})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setRegDate(todayIST);
                    setRegLocation(isHybrid ? 'WFO' : 'ON_SITE');
                    setRegModalOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#F7F5EC] dark:bg-[#26301B] hover:bg-[#E9EFDC] border border-[#DCE3D2] dark:border-[#30382B] font-medium"
                >
                  Regularise ({myCompliance?.regularisationsUsed ?? 0}/{myCompliance?.maxRegularisationQuota ?? 3})
                </button>
              </div>
            </div>

            {/* Combined Leave Balance Card (Sick/Casual + Earned Leave) */}
            <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#5B6352] dark:text-[#A8B29D] uppercase tracking-wider">
                    Time Off Balance
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate('/leave')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#6B8F3A] hover:text-[#5A7B2F]"
                  >
                    Manage
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl bg-[#F7F5EC] dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B]">
                    <p className="text-[11px] font-medium text-[#5B6352] dark:text-[#A8B29D]">Sick / Casual (S/C)</p>
                    <p className="font-display text-2xl font-extrabold tabular-nums mt-1">
                      {myLeaveBal?.scUsable ?? 0}
                    </p>
                    <p className="text-[10px] text-[#5B6352] dark:text-[#A8B29D] mt-0.5 tabular-nums">
                      {myLeaveBal?.scHeld ? `${myLeaveBal.scHeld}d held pending` : 'Expires Dec 31'}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#E9EFDC]/65 dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B]">
                    <p className="text-[11px] font-medium text-[#5B6352] dark:text-[#A8B29D]">Earned Leave (EL)</p>
                    <p className="font-display text-2xl font-extrabold tabular-nums mt-1">
                      {myLeaveBal?.elUsable ?? 0}
                    </p>
                    <p className="text-[10px] text-[#5B6352] dark:text-[#A8B29D] mt-0.5 tabular-nums">
                      {myLeaveBal?.elHeld ? `${myLeaveBal.elHeld}d held pending` : 'Cap 30d · +1.5/mo'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-[#DCE3D2] dark:border-[#30382B] flex items-center justify-between text-xs text-[#5B6352] dark:text-[#A8B29D]">
                <span>Paternity (7d) · Maternity (26w) · Bereavement (7d)</span>
                <button
                  type="button"
                  onClick={() => navigate('/leave?apply=1')}
                  className="px-3 py-1.5 rounded-lg bg-[#6B8F3A] hover:bg-[#5A7B2F] text-white font-semibold whitespace-nowrap"
                >
                  Apply Leave
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Pending Manager / P&C Approvals Queue */}
        {(pendingLeaves.length > 0 || pendingExtraWfh.length > 0 || pendingRegularisations.length > 0) && (
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE3D2] dark:border-[#30382B] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#6B8F3A]" />
                <h3 className="font-display text-sm font-bold">
                  Pending Approvals ({pendingLeaves.length + pendingExtraWfh.length + pendingRegularisations.length})
                </h3>
              </div>
              <span className="text-[11px] text-[#5B6352] dark:text-[#A8B29D]">
                Includes direct reports, active manager proxies & leave escalations
              </span>
            </div>

            <div className="divide-y divide-[#DCE3D2]/60 dark:divide-[#30382B]">
              {pendingLeaves.map((app) => {
                const targetEmp = employees.find((e) => e.employeeId === app.employeeId);
                const overlaps = targetEmp
                  ? findTeamLeaveOverlaps(targetEmp, app.startDate, app.endDate, leaveApplications, employees, app.id)
                  : [];
                return (
                  <div key={app.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold">{app.employeeName}</span>
                        <span className="px-2 py-0.5 rounded bg-[#E9EFDC] dark:bg-[#26301B] text-[10px] font-semibold">
                          Leave · {app.leaveCode} ({app.workingDays}d)
                        </span>
                        {overlaps.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FFF3B0] text-[#7A4A10] text-[10px] font-semibold">
                            <AlertTriangle className="w-3 h-3" />
                            {overlaps.length} team overlap(s)
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#5B6352] dark:text-[#A8B29D]">
                        {app.startDate} to {app.endDate} · {app.reason}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void approveLeave(app)}
                        className="px-3 py-1.5 text-xs font-semibold bg-[#6B8F3A] hover:bg-[#5A7B2F] text-white rounded-lg"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void rejectLeave(app, 'Declined from Daily Patch queue')}
                        className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#26301B] border border-[#DCE3D2] text-[#A3251E] rounded-lg hover:bg-[#FDF2F2]"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                );
              })}

              {pendingExtraWfh.map((req) => (
                <div key={req.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold">{req.employeeName}</span>
                      <span className="px-2 py-0.5 rounded bg-[#FFF3B0] text-[#7A4A10] text-[10px] font-semibold">
                        Extra WFH · {req.date}
                      </span>
                    </div>
                    <p className="text-xs text-[#5B6352] dark:text-[#A8B29D] mt-0.5">{req.reason}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void reviewExtraWfhRequest(req, 'Approved')}
                      className="px-3 py-1.5 text-xs font-semibold bg-[#6B8F3A] hover:bg-[#5A7B2F] text-white rounded-lg"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void reviewExtraWfhRequest(req, 'Rejected')}
                      className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#26301B] border border-[#DCE3D2] text-[#A3251E] rounded-lg"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}

              {pendingRegularisations.map((req) => (
                <div key={req.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold">{req.employeeName}</span>
                      <span className="px-2 py-0.5 rounded bg-[#E9EFDC] dark:bg-[#26301B] text-[10px] font-semibold">
                        Regularisation · {req.date} ({req.requestedLocation})
                      </span>
                    </div>
                    <p className="text-xs text-[#5B6352] dark:text-[#A8B29D] mt-0.5">{req.reason}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void reviewRegularisationRequest(req, 'Approved')}
                      className="px-3 py-1.5 text-xs font-semibold bg-[#6B8F3A] hover:bg-[#5A7B2F] text-white rounded-lg"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void reviewRegularisationRequest(req, 'Rejected')}
                      className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#26301B] border border-[#DCE3D2] text-[#A3251E] rounded-lg"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Team / Company Compliance Breakdown & Month-End Review Report */}
        {showComplianceTable && (
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl overflow-hidden">
            <div className="p-5 border-b border-[#DCE3D2] dark:border-[#30382B] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <h3 className="font-display text-base font-bold">
                    {isElevated ? 'Company Hybrid Compliance & Month-End Report' : 'Team Hybrid Compliance Breakdown'}
                  </h3>
                  {monthLockRecord?.locked && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E9EFDC] text-[#1E4D33] text-[10px] font-semibold">
                      <Lock className="w-3 h-3" />
                      Reviewed & Locked
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#5B6352] dark:text-[#A8B29D] mt-0.5">
                  Slabs: 0–2 short Compliant · 3–5 Discrepancy 1 (0.5 EL) · 6–8 Discrepancy 2 (1 EL) · 9+ Discrepancy 3 (1 payday)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isPcAdmin && (
                  <button
                    type="button"
                    onClick={() => void toggleMonthReviewLock(reportMonth, !monthLockRecord?.locked)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                      monthLockRecord?.locked
                        ? 'bg-[#F7F5EC] border-[#DCE3D2] text-[#1E241B]'
                        : 'bg-[#E9EFDC] border-[#6B8F3A] text-[#1E241B]'
                    }`}
                  >
                    {monthLockRecord?.locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    {monthLockRecord?.locked ? 'Unlock Month' : 'Mark Month Reviewed'}
                  </button>
                )}

                {canExportExcel && (
                  <button
                    type="button"
                    onClick={handleExportComplianceXlsx}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export .xlsx
                  </button>
                )}
              </div>
            </div>

            {/* Slab Summary Strip + Filters */}
            <div className="px-5 py-3.5 bg-[#F7F5EC]/70 dark:bg-[#26301B]/40 border-b border-[#DCE3D2] dark:border-[#30382B] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {(['COMPLIANT', 'SLAB_1', 'SLAB_2', 'SLAB_3'] as const).map((code) => {
                  const meta = DISCREPANCY_SLAB_META[code];
                  const count =
                    code === 'COMPLIANT'
                      ? slabCounts.compliant
                      : code === 'SLAB_1'
                      ? slabCounts.slab1
                      : code === 'SLAB_2'
                      ? slabCounts.slab2
                      : slabCounts.slab3;
                  return (
                    <span
                      key={code}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-medium"
                      style={{
                        backgroundColor: meta.glowBgColor,
                        color: meta.textColor,
                        borderColor: meta.borderColor,
                      }}
                    >
                      <span className="font-bold tabular-nums">{count}</span>
                      <span>{meta.tierLabel}</span>
                    </span>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="month"
                  value={reportMonth}
                  onChange={(e) => setReportMonth(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg font-mono-tabular"
                />
                <input
                  type="text"
                  placeholder="Search name or ID..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg"
                />
                <select
                  value={wsFilter}
                  onChange={(e) => setWsFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg"
                >
                  <option value="ALL">All Workspaces</option>
                  {workspaces.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.type})
                    </option>
                  ))}
                </select>
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg"
                >
                  <option value="ALL">All Departments</option>
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F5EC]/60 dark:bg-[#26301B]/60 border-b border-[#DCE3D2] dark:border-[#30382B] text-[11px] font-semibold text-[#5B6352] dark:text-[#A8B29D] uppercase tracking-wider">
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Workspace</th>
                    <th className="py-3 px-4">Target</th>
                    <th className="py-3 px-4">Done</th>
                    <th className="py-3 px-4">Shortfall</th>
                    <th className="py-3 px-4">Extra WFH</th>
                    <th className="py-3 px-4">Regularisations</th>
                    <th className="py-3 px-4">Slab & Penalty</th>
                    <th className="py-3 px-4 text-right">Adjust</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3D2]/60 dark:divide-[#30382B]">
                  {filteredSummaries.map((row) => {
                    const empObj = employees.find((e) => e.employeeId === row.employeeId);
                    const wsName = workspaces.find((w) => w.id === row.workspaceId)?.name || row.workspaceId;
                    return (
                      <tr key={row.employeeId} className="hover:bg-[#F7F5EC]/50 dark:hover:bg-[#26301B]/30">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <Avatar src={empObj?.avatarUrl} name={row.employeeName} size="xs" />
                            <div>
                              <p className="font-semibold">{row.employeeName}</p>
                              <p className="text-[11px] text-[#5B6352] dark:text-[#A8B29D]">{row.department}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span>{wsName}</span>
                          <span className="ml-1 text-[10px] text-[#5B6352]">({row.workspaceType})</span>
                        </td>
                        <td className="py-3 px-4 font-mono-tabular">
                          {row.workspaceType === 'On-site' ? '—' : row.targetOfficeDays}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular font-semibold">
                          {row.workspaceType === 'On-site' ? '—' : row.officeDaysDone}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular">
                          {row.workspaceType === 'On-site' ? '0' : row.shortfall}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular">
                          {row.approvedExtraWfh}/{row.maxExtraWfhQuota}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular">
                          {row.regularisationsUsed}/{row.maxRegularisationQuota}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {row.workspaceType === 'On-site' ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#E9EFDC] text-[#1E4D33] text-[11px] font-medium">
                              On-site
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold"
                              style={{
                                backgroundColor: row.glowBgColor,
                                color: row.textColor,
                                borderColor: row.borderColor,
                              }}
                            >
                              {row.tierLabel} · {row.penaltyLabel}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {row.workspaceType === 'Hybrid' && !monthLockRecord?.locked && (
                            <button
                              type="button"
                              onClick={() => {
                                setExcuseTarget({ employeeId: row.employeeId, employeeName: row.employeeName });
                                setExcuseDate(todayIST);
                              }}
                              className="px-2.5 py-1 text-[11px] font-medium border border-[#DCE3D2] dark:border-[#30382B] rounded-md hover:bg-[#E9EFDC] dark:hover:bg-[#26301B]"
                            >
                              Excuse / Adjust
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Extra WFH Request Modal */}
      {extraWfhModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/45 p-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl shadow-xl max-w-md w-full p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3D2] dark:border-[#30382B]">
              <h3 className="font-display text-sm font-bold">Request Extra WFH</h3>
              <button type="button" onClick={() => setExtraWfhModalOpen(false)}>
                <X className="w-4 h-4 text-[#5B6352]" />
              </button>
            </div>
            <form onSubmit={handleExtraWfhSubmit} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-medium mb-1">Scheduled WFO Date *</label>
                <input
                  type="date"
                  required
                  value={extraWfhDate}
                  onChange={(e) => setExtraWfhDate(e.target.value)}
                  className="w-full px-3 py-2 border border-[#DCE3D2] dark:border-[#30382B] rounded-lg bg-white dark:bg-[#26301B] font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Reason for WFO → WFH *</label>
                <textarea
                  rows={3}
                  required
                  value={extraWfhReason}
                  onChange={(e) => setExtraWfhReason(e.target.value)}
                  placeholder="Explain why you need to work remotely on this scheduled office day..."
                  className="w-full px-3 py-2 border border-[#DCE3D2] dark:border-[#30382B] rounded-lg bg-white dark:bg-[#26301B]"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setExtraWfhModalOpen(false)}
                  className="px-4 py-2 border border-[#DCE3D2] rounded-lg"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 bg-[#6B8F3A] text-white font-semibold rounded-lg">
                  Submit to Manager
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Regularisation Modal */}
      {regModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/45 p-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl shadow-xl max-w-md w-full p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3D2] dark:border-[#30382B]">
              <h3 className="font-display text-sm font-bold">Request Check-In Regularisation</h3>
              <button type="button" onClick={() => setRegModalOpen(false)}>
                <X className="w-4 h-4 text-[#5B6352]" />
              </button>
            </div>
            <form onSubmit={handleRegSubmit} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-medium mb-1">Date (IST) *</label>
                <input
                  type="date"
                  required
                  value={regDate}
                  onChange={(e) => setRegDate(e.target.value)}
                  className="w-full px-3 py-2 border border-[#DCE3D2] dark:border-[#30382B] rounded-lg bg-white dark:bg-[#26301B] font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Actual Work Location *</label>
                <select
                  value={regLocation}
                  onChange={(e) => setRegLocation(e.target.value as 'WFO' | 'WFH' | 'ON_SITE')}
                  className="w-full px-3 py-2 border border-[#DCE3D2] dark:border-[#30382B] rounded-lg bg-white dark:bg-[#26301B]"
                >
                  <option value="WFO">Working From Office (WFO)</option>
                  <option value="WFH">Working From Home (WFH)</option>
                  <option value="ON_SITE">On Site (Farm)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Reason *</label>
                <textarea
                  rows={3}
                  required
                  value={regReason}
                  onChange={(e) => setRegReason(e.target.value)}
                  placeholder="Missed window or biometric issue..."
                  className="w-full px-3 py-2 border border-[#DCE3D2] dark:border-[#30382B] rounded-lg bg-white dark:bg-[#26301B]"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setRegModalOpen(false)} className="px-4 py-2 border border-[#DCE3D2] rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 bg-[#6B8F3A] text-white font-semibold rounded-lg">
                  Send to Manager
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manager/P&C Excuse Deviation Modal */}
      {excuseTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/45 p-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl shadow-xl max-w-md w-full p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3D2] dark:border-[#30382B]">
              <h3 className="font-display text-sm font-bold">Adjust / Excuse Day · {excuseTarget.employeeName}</h3>
              <button type="button" onClick={() => setExcuseTarget(null)}>
                <X className="w-4 h-4 text-[#5B6352]" />
              </button>
            </div>
            <form onSubmit={handleExcuseSubmit} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-medium mb-1">Date (IST) *</label>
                <input
                  type="date"
                  required
                  value={excuseDate}
                  onChange={(e) => setExcuseDate(e.target.value)}
                  className="w-full px-3 py-2 border border-[#DCE3D2] dark:border-[#30382B] rounded-lg bg-white dark:bg-[#26301B] font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Approved Location</label>
                <select
                  value={excuseLocation}
                  onChange={(e) => setExcuseLocation(e.target.value as 'WFH' | 'WFO')}
                  className="w-full px-3 py-2 border border-[#DCE3D2] dark:border-[#30382B] rounded-lg bg-white dark:bg-[#26301B]"
                >
                  <option value="WFH">Excused WFH (Counts as approved Extra WFH)</option>
                  <option value="WFO">Verified In Office (WFO)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Reason *</label>
                <textarea
                  rows={2}
                  required
                  value={excuseReason}
                  onChange={(e) => setExcuseReason(e.target.value)}
                  placeholder="Manager or P&C note..."
                  className="w-full px-3 py-2 border border-[#DCE3D2] dark:border-[#30382B] rounded-lg bg-white dark:bg-[#26301B]"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setExcuseTarget(null)} className="px-4 py-2 border border-[#DCE3D2] rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 bg-[#6B8F3A] text-white font-semibold rounded-lg">
                  Save Override
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
};
