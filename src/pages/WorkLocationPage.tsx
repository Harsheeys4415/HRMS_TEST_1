import React, { useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  Download,
  FileSpreadsheet,
  Home,
  MapPin,
  Plus,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { Avatar } from '../components/Avatar';
import { Layout } from '../components/Layout';
import { useApp } from '../context/AppContext';
import { Holiday } from '../types/hrms';
import { computeEmployeeDiscrepancy } from '../utils/discrepancyEngine';
import {
  downloadHolidayTemplateXlsx,
  exportWorkbookToXlsx,
  ParsedHolidayRow,
  parseHolidaySpreadsheet,
} from '../utils/exportUtils';
import { formatMonthLabel, formatReadableDate, getDaysInMonth, parseISODateSafe } from '../utils/istDate';
import {
  holidayAppliesToWorkspace,
  isConvertedThursday,
  resolveEmployeeWorkspaceAndShift,
  resolveScheduledWorkLocation,
} from '../utils/workSchedule';

type WorkTab = 'live_board' | 'calendar' | 'holidays';

export const WorkLocationPage: React.FC = () => {
  const {
    currentEmployee,
    isPcAdmin,
    isFounderAdmin,
    canExportExcel,
    employees,
    workspaces,
    shifts,
    attendance,
    workLocationRecords,
    leaveApplications,
    extraWfhRequests,
    regularisationRequests,
    companySchedule,
    employeeOverrides,
    holidays,
    companySettings,
    managerProxies,
    getAuthoritativeIST,
    saveLocationException,
    saveHoliday,
    publishBulkHolidays,
    deleteHoliday,
    logExportAudit,
  } = useApp();

  const isElevated = isPcAdmin || isFounderAdmin;
  const todayIST = getAuthoritativeIST().dateStr;
  const [activeTab, setActiveTab] = useState<WorkTab>('live_board');

  // Live Board State
  const [boardDate, setBoardDate] = useState(todayIST);
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  // Calendar State
  const [calMonth, setCalMonth] = useState(() => todayIST.slice(0, 7));
  const [selectedEmpId, setSelectedEmpId] = useState(() => currentEmployee?.employeeId || 'EMP001');
  const [dayModalDate, setDayModalDate] = useState<string | null>(null);
  const [overrideLoc, setOverrideLoc] = useState<'WFO' | 'WFH' | 'ON_SITE'>('WFO');
  const [overrideReason, setOverrideReason] = useState('');

  // Holiday Upload / Add State
  const [holDate, setHolDate] = useState('');
  const [holName, setHolName] = useState('');
  const [holScope, setHolScope] = useState('All');
  const [parsedRows, setParsedRows] = useState<ParsedHolidayRow[]>([]);
  const [publishingHolidays, setPublishingHolidays] = useState(false);

  const departments = useMemo(
    () => Array.from(new Set(employees.map((e) => e.department).filter(Boolean))).sort(),
    [employees]
  );

  // Determine whether current viewer can see a given On-site employee on the Live Board
  const canSeeOnsiteEmployee = (empId: string, reportingMgrId?: string): boolean => {
    if (isElevated) return true;
    if (!currentEmployee) return false;
    if (empId === currentEmployee.employeeId) return true;
    if (reportingMgrId && reportingMgrId === currentEmployee.employeeId) return true;
    if (
      reportingMgrId &&
      managerProxies.some(
        (p) =>
          p.active &&
          p.managerEmployeeId === reportingMgrId &&
          p.proxyEmployeeId === currentEmployee.employeeId &&
          todayIST >= p.startDate &&
          todayIST <= p.endDate
      )
    ) {
      return true;
    }
    return false;
  };

  // Live Board Computation (STRICT leave privacy: peers only see "On leave", never leave type!)
  const liveBoardGroups = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const inOffice: Array<{ empName: string; dept: string; id: string; avatar?: string; tags: string[] }> = [];
    const remote: Array<{ empName: string; dept: string; id: string; avatar?: string; tags: string[] }> = [];
    const onLeave: Array<{ empName: string; dept: string; id: string; avatar?: string; tags: string[] }> = [];
    const pendingMissed: Array<{ empName: string; dept: string; id: string; avatar?: string; tags: string[] }> = [];
    const onSiteByWs: Record<string, Array<{ empName: string; dept: string; id: string; avatar?: string; tags: string[] }>> = {};

    for (const emp of employees) {
      if (emp.employmentStatus === 'Inactive') continue;
      if (deptFilter !== 'ALL' && emp.department !== deptFilter) continue;
      if (q && !emp.fullName.toLowerCase().includes(q) && !emp.department.toLowerCase().includes(q)) continue;

      const { workspace, shift } = resolveEmployeeWorkspaceAndShift(emp, workspaces, shifts);
      const isOnsiteWs = workspace?.type === 'On-site';

      if (isOnsiteWs && !canSeeOnsiteEmployee(emp.employeeId, emp.reportingManagerId)) {
        continue;
      }

      const leave = leaveApplications.find(
        (l) =>
          l.employeeId === emp.employeeId &&
          l.status === 'Approved' &&
          boardDate >= l.startDate &&
          boardDate <= l.endDate
      );
      const att = attendance.find((a) => a.employeeId === emp.employeeId && a.date === boardDate);
      const locRec = workLocationRecords.find((r) => r.employeeId === emp.employeeId && r.date === boardDate);
      const extraWfh = extraWfhRequests.find((r) => r.employeeId === emp.employeeId && r.date === boardDate);
      const scheduled = resolveScheduledWorkLocation(
        boardDate,
        companySchedule,
        employeeOverrides[emp.employeeId],
        holidays,
        workspace,
        shift
      );

      const entry = {
        empName: emp.fullName,
        dept: emp.department,
        id: emp.employeeId,
        avatar: emp.avatarUrl,
        tags: [] as string[],
      };

      if (leave?.durationType === 'Half Day') {
        entry.tags.push('Half day');
      }
      if (extraWfh?.status === 'Approved') {
        entry.tags.push('Extra WFH (approved)');
      } else if (extraWfh?.status === 'Pending') {
        entry.tags.push('Extra WFH (pending)');
      }

      if (leave?.durationType === 'Full Day' || att?.status === 'On Leave' || locRec?.actualLocation === 'Leave') {
        // NEVER include leave type (EL / S/C / Bereavement) in tags!
        onLeave.push(entry);
        continue;
      }

      if (scheduled === 'Weekly Off' || scheduled === 'Holiday') {
        continue;
      }

      const actual = att?.workLocation || locRec?.actualLocation;
      if (isOnsiteWs) {
        const wsName = workspace?.name || 'Farm';
        if (!onSiteByWs[wsName]) onSiteByWs[wsName] = [];
        if (actual === 'ON_SITE' || actual === 'WFO') {
          entry.tags.push('Checked in');
        } else {
          entry.tags.push(boardDate < todayIST ? 'Missed' : 'Pending');
        }
        onSiteByWs[wsName].push(entry);
      } else if (actual === 'WFO') {
        inOffice.push(entry);
      } else if (actual === 'WFH') {
        remote.push(entry);
      } else {
        entry.tags.push(boardDate < todayIST ? 'Missed' : `Scheduled ${scheduled}`);
        pendingMissed.push(entry);
      }
    }

    return { inOffice, remote, onLeave, pendingMissed, onSiteByWs };
  }, [
    employees,
    workspaces,
    shifts,
    deptFilter,
    searchTerm,
    leaveApplications,
    attendance,
    workLocationRecords,
    extraWfhRequests,
    companySchedule,
    employeeOverrides,
    holidays,
    boardDate,
    todayIST,
    isElevated,
    currentEmployee,
    managerProxies,
  ]);

  // Calendar View Data
  const calendarEmployee = useMemo(() => {
    if (!isElevated && currentEmployee) {
      const target = employees.find((e) => e.employeeId === selectedEmpId);
      if (target && (target.employeeId === currentEmployee.employeeId || target.reportingManagerId === currentEmployee.employeeId)) {
        return target;
      }
      return currentEmployee;
    }
    return employees.find((e) => e.employeeId === selectedEmpId) || currentEmployee || employees[0];
  }, [isElevated, currentEmployee, employees, selectedEmpId]);

  const calendarDiscrepancy = useMemo(() => {
    if (!calendarEmployee) return null;
    return computeEmployeeDiscrepancy({
      employee: calendarEmployee,
      month: calMonth,
      todayIST,
      workLocationRecords,
      attendanceRecords: attendance,
      leaveApplications,
      extraWfhRequests,
      regularisationRequests,
      companySchedule,
      employeeOverride: employeeOverrides[calendarEmployee.employeeId],
      holidays,
      workspaces,
      shifts,
      maxExtraWfhQuota: companySettings.monthlyExtraWfhLimit ?? 2,
      maxRegularisationQuota: companySettings.monthlyRegularisationLimit ?? 3,
    });
  }, [
    calendarEmployee,
    calMonth,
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

  const calendarCells = useMemo(() => {
    if (!calendarEmployee) return [];
    const { workspace, shift } = resolveEmployeeWorkspaceAndShift(calendarEmployee, workspaces, shifts);
    const dates = getDaysInMonth(calMonth);
    const firstDt = parseISODateSafe(dates[0]);
    const mondayFirstOffset = (firstDt.getUTCDay() + 6) % 7;

    const cells: Array<{
      dateStr: string | null;
      scheduled?: string;
      actual?: string;
      convertedThu?: boolean;
      holidayName?: string;
    }> = Array.from({ length: mondayFirstOffset }, () => ({ dateStr: null }));

    for (const d of dates) {
      const sched = resolveScheduledWorkLocation(
        d,
        companySchedule,
        employeeOverrides[calendarEmployee.employeeId],
        holidays,
        workspace,
        shift
      );
      const hol = holidays.find((h) => h.date === d && holidayAppliesToWorkspace(h, workspace?.id));
      const att = attendance.find((a) => a.employeeId === calendarEmployee.employeeId && a.date === d);
      const locRec = workLocationRecords.find((r) => r.employeeId === calendarEmployee.employeeId && r.date === d);
      const leave = leaveApplications.find(
        (l) => l.employeeId === calendarEmployee.employeeId && l.status === 'Approved' && d >= l.startDate && d <= l.endDate
      );

      let actual: string = att?.workLocation || locRec?.actualLocation || '';
      if (leave) actual = 'Leave';
      else if (!actual && d < todayIST && sched !== 'Weekly Off' && sched !== 'Holiday') actual = 'Missed';

      cells.push({
        dateStr: d,
        scheduled: sched,
        actual,
        convertedThu: workspace?.type === 'Hybrid' && isConvertedThursday(d),
        holidayName: hol?.name,
      });
    }

    return cells;
  }, [
    calendarEmployee,
    calMonth,
    workspaces,
    shifts,
    companySchedule,
    employeeOverrides,
    holidays,
    attendance,
    workLocationRecords,
    leaveApplications,
    todayIST,
  ]);

  const handleUploadHolidayFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const rows = await parseHolidaySpreadsheet(file);
    setParsedRows(rows);
    e.target.value = '';
  };

  const handlePublishParsed = async () => {
    const valid = parsedRows.filter((r) => !r.error);
    if (valid.length === 0) return;
    setPublishingHolidays(true);
    try {
      await publishBulkHolidays(
        valid.map((v) => ({
          date: v.date,
          name: v.name,
          appliesTo: v.appliesToRaw,
        }))
      );
      setParsedRows([]);
    } finally {
      setPublishingHolidays(false);
    }
  };

  const handleAddSingleHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holDate || !holName.trim()) return;
    await saveHoliday({
      id: `${holDate}_${holScope}`,
      date: holDate,
      name: holName.trim(),
      appliesTo: holScope,
      optional: false,
    });
    setHolDate('');
    setHolName('');
  };

  const handleExportLiveBoard = () => {
    if (!canExportExcel) return;
    const rows = [
      ...liveBoardGroups.inOffice.map((r) => [r.id, r.empName, r.dept, 'In office', r.tags.join(', ')]),
      ...liveBoardGroups.remote.map((r) => [r.id, r.empName, r.dept, 'Remote', r.tags.join(', ')]),
      ...liveBoardGroups.onLeave.map((r) => [r.id, r.empName, r.dept, 'On leave', r.tags.join(', ')]),
      ...liveBoardGroups.pendingMissed.map((r) => [r.id, r.empName, r.dept, 'Pending / Missed', r.tags.join(', ')]),
      ...Object.entries(liveBoardGroups.onSiteByWs).flatMap(([ws, list]) =>
        list.map((r) => [r.id, r.empName, r.dept, `On site (${ws})`, r.tags.join(', ')])
      ),
    ];
    exportWorkbookToXlsx({
      filename: `ARL_Whos_Where_${boardDate}.xlsx`,
      title: `Who's Where Board (${boardDate})`,
      sheets: [{ sheetName: 'Live Board', headers: ['Employee ID', 'Name', 'Department', 'Status', 'Notes'], rows }],
      onExportAudit: logExportAudit,
    });
  };

  const onsiteTotal = Object.values(liveBoardGroups.onSiteByWs).reduce((s, arr) => s + arr.length, 0);

  return (
    <Layout title="Who's Where" breadcrumbs={[{ label: 'Live Presence, Hybrid Calendar & Holidays' }]}>
      <div className="space-y-5">
        {/* Top Tab Navigation */}
        <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-xl p-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto">
            {[
              { id: 'live_board' as const, label: "Today's Live Board", icon: Users },
              { id: 'calendar' as const, label: 'Monthly Calendar', icon: Calendar },
              { id: 'holidays' as const, label: `Holidays (${holidays.length})`, icon: FileSpreadsheet },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'bg-[#6B8F3A] text-white'
                      : 'text-[#5B6352] dark:text-[#A8B29D] hover:bg-[#F7F5EC] dark:hover:bg-[#26301B]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {canExportExcel && activeTab === 'live_board' && (
            <button
              type="button"
              onClick={handleExportLiveBoard}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              Export .xlsx
            </button>
          )}
        </div>

        {/* TAB 1: TODAY'S LIVE BOARD */}
        {activeTab === 'live_board' && (
          <div className="space-y-5">
            {/* Filters & Summary Counters */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={boardDate}
                  onChange={(e) => setBoardDate(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg font-mono-tabular"
                />
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg"
                >
                  <option value="ALL">All Departments</option>
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Search team member..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-3 py-1 rounded-full bg-[#D8F3DC] text-[#1E4D33] font-semibold tabular-nums">
                  {liveBoardGroups.inOffice.length} In office
                </span>
                <span className="px-3 py-1 rounded-full bg-[#E9EFDC] text-[#1E241B] font-semibold tabular-nums">
                  {liveBoardGroups.remote.length} Remote
                </span>
                <span className="px-3 py-1 rounded-full bg-[#FFF3B0] text-[#7A4A10] font-semibold tabular-nums">
                  {liveBoardGroups.onLeave.length} On leave
                </span>
                <span className="px-3 py-1 rounded-full bg-white dark:bg-[#20251C] border border-[#DCE3D2] text-[#5B6352] font-semibold tabular-nums">
                  {liveBoardGroups.pendingMissed.length} Pending / Missed
                </span>
                {onsiteTotal > 0 && (
                  <span className="px-3 py-1 rounded-full bg-[#E9EFDC] border border-[#6B8F3A] text-[#1E241B] font-semibold tabular-nums">
                    {onsiteTotal} On site
                  </span>
                )}
              </div>
            </div>

            {/* Live Board Columns */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {[
                { title: 'In office', icon: Building2, list: liveBoardGroups.inOffice, empty: 'No one checked in at office.' },
                { title: 'Remote', icon: Home, list: liveBoardGroups.remote, empty: 'No one working remotely.' },
                { title: 'On leave', icon: Calendar, list: liveBoardGroups.onLeave, empty: 'No one on leave today.' },
                { title: 'Pending / Missed', icon: Users, list: liveBoardGroups.pendingMissed, empty: 'Everyone accounted for.' },
              ].map((col) => {
                const Icon = col.icon;
                return (
                  <div
                    key={col.title}
                    className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl overflow-hidden flex flex-col"
                  >
                    <div className="px-4 py-3 border-b border-[#DCE3D2] dark:border-[#30382B] flex items-center justify-between bg-[#F7F5EC]/60 dark:bg-[#26301B]/50">
                      <span className="inline-flex items-center gap-2 text-xs font-bold">
                        <Icon className="w-3.5 h-3.5 text-[#6B8F3A]" />
                        {col.title}
                      </span>
                      <span className="text-xs font-mono-tabular font-bold text-[#5B6352]">{col.list.length}</span>
                    </div>
                    <div className="p-3 space-y-2 max-h-[420px] overflow-y-auto">
                      {col.list.length === 0 ? (
                        <p className="text-xs text-[#5B6352] dark:text-[#A8B29D] py-6 text-center">{col.empty}</p>
                      ) : (
                        col.list.map((item) => (
                          <div
                            key={item.id}
                            className="p-2.5 rounded-xl bg-[#F7F5EC]/60 dark:bg-[#26301B]/40 border border-[#DCE3D2]/70 dark:border-[#30382B] flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Avatar src={item.avatar} name={item.empName} size="xs" />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold truncate">{item.empName}</p>
                                <p className="text-[10px] text-[#5B6352] dark:text-[#A8B29D] truncate">{item.dept}</p>
                              </div>
                            </div>
                            {item.tags.length > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-[#FFF3B0] text-[#7A4A10] text-[10px] font-semibold whitespace-nowrap">
                                {item.tags[0]}
                              </span>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* On-site Farm Groups (Shown ONLY to branch managers / P&C / Admin) */}
            {Object.keys(liveBoardGroups.onSiteByWs).length > 0 && (
              <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#6B8F3A]" />
                  <h3 className="font-display text-sm font-bold">On-site Farm Presence (Manager & P&C View)</h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {Object.entries(liveBoardGroups.onSiteByWs).map(([wsName, members]) => (
                    <div key={wsName} className="p-4 rounded-xl bg-[#F7F5EC] dark:bg-[#26301B]/50 border border-[#DCE3D2] dark:border-[#30382B]">
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-xs font-bold">{wsName}</span>
                        <span className="text-xs font-mono-tabular text-[#5B6352]">{members.length} staff</span>
                      </div>
                      <div className="space-y-2">
                        {members.map((m) => (
                          <div key={m.id} className="flex items-center justify-between text-xs bg-white dark:bg-[#20251C] px-3 py-2 rounded-lg border border-[#DCE3D2]/60">
                            <span className="font-medium">{m.empName}</span>
                            <span className="text-[11px] font-semibold text-[#6B8F3A]">{m.tags.join(' · ')}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: MONTHLY HYBRID CALENDAR */}
        {activeTab === 'calendar' && calendarEmployee && (
          <div className="space-y-5">
            <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="month"
                  value={calMonth}
                  onChange={(e) => setCalMonth(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-white dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg font-mono-tabular"
                />
                <select
                  value={calendarEmployee.employeeId}
                  onChange={(e) => setSelectedEmpId(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-white dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg"
                >
                  {employees
                    .filter(
                      (e) =>
                        isElevated ||
                        e.employeeId === currentEmployee?.employeeId ||
                        e.reportingManagerId === currentEmployee?.employeeId
                    )
                    .map((e) => (
                      <option key={e.employeeId} value={e.employeeId}>
                        {e.fullName} ({e.department})
                      </option>
                    ))}
                </select>
              </div>

              {calendarDiscrepancy && (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <div className="px-3 py-1.5 rounded-lg bg-[#F7F5EC] dark:bg-[#26301B] border border-[#DCE3D2]">
                    Target WFO: <span className="font-mono-tabular font-bold">{calendarDiscrepancy.targetOfficeDays}</span>
                  </div>
                  <div className="px-3 py-1.5 rounded-lg bg-[#D8F3DC] text-[#1E4D33]">
                    Actual WFO: <span className="font-mono-tabular font-bold">{calendarDiscrepancy.officeDaysDone}</span>
                  </div>
                  <div className="px-3 py-1.5 rounded-lg bg-[#FFF3B0] text-[#7A4A10]">
                    Shortfall: <span className="font-mono-tabular font-bold">{calendarDiscrepancy.shortfall}</span>
                  </div>
                  <div className="px-3 py-1.5 rounded-lg bg-[#E9EFDC] text-[#1E241B]">
                    Extra WFH: <span className="font-mono-tabular font-bold">{calendarDiscrepancy.approvedExtraWfh}/{calendarDiscrepancy.maxExtraWfhQuota}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-sm font-bold">
                  {calendarEmployee.fullName} · {formatMonthLabel(calMonth)}
                </h3>
                <span className="text-[11px] text-[#5B6352] dark:text-[#A8B29D]">
                  2nd & 4th Saturdays Off · Other Saturdays WFH · Converted Thursdays = WFO
                </span>
              </div>

              <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-[#5B6352] pb-2">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                  <div key={d}>{d}</div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {calendarCells.map((cell, idx) => {
                  if (!cell.dateStr) {
                    return <div key={`empty-${idx}`} className="min-h-[84px] rounded-xl bg-[#F7F5EC]/40 dark:bg-[#171A14]/40" />;
                  }
                  const dayNum = Number(cell.dateStr.slice(8, 10));
                  const isToday = cell.dateStr === todayIST;
                  const displayMode = cell.actual || cell.scheduled || '';
                  const tone =
                    displayMode === 'WFO'
                      ? 'bg-[#D8F3DC]/65 border-[#74C69D] text-[#1E4D33]'
                      : displayMode === 'WFH'
                      ? 'bg-[#E9EFDC]/65 border-[#DCE3D2] text-[#1E241B]'
                      : displayMode === 'ON_SITE'
                      ? 'bg-[#E9EFDC] border-[#6B8F3A] text-[#1E241B]'
                      : displayMode === 'Leave'
                      ? 'bg-[#FFF3B0] border-[#F4A261] text-[#7A4A10]'
                      : displayMode === 'Holiday'
                      ? 'bg-[#FFF3B0]/70 border-[#E6D5A7] text-[#6B420D]'
                      : displayMode === 'Missed'
                      ? 'bg-[#FFD6D6] border-[#E76F51] text-[#7E2A17]'
                      : 'bg-[#F7F5EC] border-[#DCE3D2]/70 text-[#5B6352]';

                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      onClick={() => {
                        if (isElevated || calendarEmployee.reportingManagerId === currentEmployee?.employeeId) {
                          setDayModalDate(cell.dateStr);
                          setOverrideLoc(displayMode === 'WFH' ? 'WFH' : displayMode === 'ON_SITE' ? 'ON_SITE' : 'WFO');
                        }
                      }}
                      className={`min-h-[84px] p-2 rounded-xl border text-left flex flex-col justify-between transition-colors ${tone} ${
                        isToday ? 'ring-2 ring-[#6B8F3A]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span className="font-mono-tabular text-xs font-bold">{dayNum}</span>
                        {cell.convertedThu && (
                          <span className="text-[9px] font-semibold px-1 rounded bg-[#FFF3B0] text-[#7A4A10]">
                            Conv Thu
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="text-[11px] font-semibold block truncate">
                          {cell.holidayName || displayMode}
                        </span>
                        {cell.actual && cell.scheduled && cell.actual !== cell.scheduled && (
                          <span className="text-[9px] opacity-75 block">Sched: {cell.scheduled}</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: HOLIDAYS & SPREADSHEET UPLOAD */}
        {activeTab === 'holidays' && (
          <div className="space-y-5">
            {isElevated && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Bulk Holiday Upload */}
                <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-5 space-y-3">
                  <h3 className="font-display text-sm font-bold">Bulk Holiday Upload (.xlsx / .csv)</h3>
                  <p className="text-xs text-[#5B6352] dark:text-[#A8B29D]">
                    Download the standard template, upload your annual calendar, preview errors, and publish. Approved leaves falling on newly added holidays auto-refund!
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => downloadHolidayTemplateXlsx()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-[#DCE3D2] rounded-lg hover:bg-[#F7F5EC]"
                    >
                      <Download className="w-3.5 h-3.5 text-[#6B8F3A]" />
                      Download .xlsx Template
                    </button>
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      Upload Spreadsheet
                      <input
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        onChange={handleUploadHolidayFile}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {parsedRows.length > 0 && (
                    <div className="mt-4 pt-3 border-t border-[#DCE3D2] space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold">
                          Preview: {parsedRows.filter((r) => !r.error).length} valid / {parsedRows.length} rows
                        </span>
                        <button
                          type="button"
                          disabled={publishingHolidays}
                          onClick={handlePublishParsed}
                          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#6B8F3A] rounded-lg disabled:opacity-50"
                        >
                          {publishingHolidays ? 'Publishing...' : 'Publish Valid Holidays'}
                        </button>
                      </div>
                      <div className="max-h-48 overflow-y-auto border border-[#DCE3D2] rounded-xl divide-y divide-[#DCE3D2]/60 text-xs">
                        {parsedRows.map((row) => (
                          <div key={row.rowNumber} className="px-3 py-2 flex items-center justify-between gap-2">
                            <span className="font-mono-tabular">{row.date}</span>
                            <span className="font-medium truncate flex-1">{row.name}</span>
                            <span className="text-[#5B6352]">{row.appliesToRaw}</span>
                            {row.error ? (
                              <span className="text-[#A3251E] font-semibold">{row.error}</span>
                            ) : (
                              <span className="text-[#6B8F3A] font-semibold">Valid</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Single Holiday Entry */}
                <form
                  onSubmit={handleAddSingleHoliday}
                  className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-5 space-y-3 text-xs"
                >
                  <h3 className="font-display text-sm font-bold">Add Single Holiday</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-medium mb-1">Date (IST) *</label>
                      <input
                        type="date"
                        required
                        value={holDate}
                        onChange={(e) => setHolDate(e.target.value)}
                        className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B] font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Holiday Name *</label>
                      <input
                        type="text"
                        required
                        value={holName}
                        onChange={(e) => setHolName(e.target.value)}
                        placeholder="e.g., Sankranti"
                        className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Applies To</label>
                      <select
                        value={holScope}
                        onChange={(e) => setHolScope(e.target.value)}
                        className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                      >
                        <option value="All">All Workspaces</option>
                        {workspaces.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="pt-2 flex justify-end">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Holiday
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Holiday List Table */}
            <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#DCE3D2] dark:border-[#30382B]">
                <h3 className="font-display text-sm font-bold">Declared ARL Holidays</h3>
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F5EC]/70 dark:bg-[#26301B]/60 border-b border-[#DCE3D2] text-[11px] uppercase text-[#5B6352]">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Holiday Name</th>
                    <th className="py-3 px-4">Applies To</th>
                    {isElevated && <th className="py-3 px-4 text-right">Remove</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3D2]/60 dark:divide-[#30382B]">
                  {holidays.map((h) => {
                    const wsName =
                      h.appliesTo === 'All'
                        ? 'All Workspaces'
                        : workspaces.find((w) => w.id === h.appliesTo)?.name || h.appliesTo;
                    return (
                      <tr key={h.id || h.date}>
                        <td className="py-3 px-4 font-mono-tabular">{formatReadableDate(h.date)}</td>
                        <td className="py-3 px-4 font-semibold">{h.name}</td>
                        <td className="py-3 px-4">{wsName}</td>
                        {isElevated && (
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => void deleteHoliday(h.id || h.date)}
                              className="p-1 text-[#A3251E] hover:bg-[#FDF2F2] rounded"
                              aria-label={`Delete ${h.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Calendar Override Modal */}
      {dayModalDate && calendarEmployee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/45 p-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl shadow-xl max-w-md w-full p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3D2]">
              <h3 className="font-display text-sm font-bold">
                Update Location · {calendarEmployee.fullName} ({dayModalDate})
              </h3>
              <button type="button" onClick={() => setDayModalDate(null)}>
                <X className="w-4 h-4 text-[#5B6352]" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await saveLocationException({
                  employeeId: calendarEmployee.employeeId,
                  employeeName: calendarEmployee.fullName,
                  ownerUid: calendarEmployee.uid,
                  managerUid: calendarEmployee.managerUid,
                  date: dayModalDate,
                  scheduledLocation: 'WFO',
                  actualLocation: overrideLoc,
                  isException: true,
                  exceptionReason: overrideReason.trim() || 'Manager/P&C calendar override',
                });
                setDayModalDate(null);
                setOverrideReason('');
              }}
              className="mt-4 space-y-3 text-xs"
            >
              <div>
                <label className="block font-medium mb-1">Actual Location</label>
                <select
                  value={overrideLoc}
                  onChange={(e) => setOverrideLoc(e.target.value as 'WFO' | 'WFH' | 'ON_SITE')}
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                >
                  <option value="WFO">WFO (In Office)</option>
                  <option value="WFH">WFH (Excused Remote)</option>
                  <option value="ON_SITE">ON_SITE (Farm)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Reason *</label>
                <input
                  type="text"
                  required
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Reason for schedule adjustment..."
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setDayModalDate(null)} className="px-4 py-2 border border-[#DCE3D2] rounded-lg">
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
