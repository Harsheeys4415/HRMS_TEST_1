import React, { useMemo, useState } from 'react';
import { Download, Edit2, Plus, RefreshCw, Search, X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { useApp } from '../context/AppContext';
import { AttendanceCaptureSource, AttendanceRecord, AttendanceStatus, WorkLocationType } from '../types/hrms';
import { exportWorkbookToXlsx } from '../utils/exportUtils';
import { formatMinutesToHours, getCurrentMonthIST, getTodayIST } from '../utils/istDate';

export const AttendancePage: React.FC = () => {
  const {
    isPcAdmin,
    isFounderAdmin,
    canExportExcel,
    employees,
    workspaces,
    shifts,
    currentEmployee,
    attendance,
    adjustAttendance,
    razorpayStatus,
    syncRazorpayX,
    logExportAudit,
  } = useApp();

  const [searchParams] = useSearchParams();
  const isElevated = isPcAdmin || isFounderAdmin;
  const today = getTodayIST();

  const [monthFilter, setMonthFilter] = useState(getCurrentMonthIST());
  const [dateFilter, setDateFilter] = useState(searchParams.get('date') || '');
  const [employeeFilter, setEmployeeFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || 'ALL');
  const [locationFilter, setLocationFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [syncing, setSyncing] = useState(false);

  // Manual Adjustment Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [adjEmpId, setAdjEmpId] = useState('');
  const [adjDate, setAdjDate] = useState(today);
  const [adjCheckIn, setAdjCheckIn] = useState('09:15');
  const [adjCheckOut, setAdjCheckOut] = useState('18:15');
  const [adjStatus, setAdjStatus] = useState<AttendanceStatus>('Present');
  const [adjLocation, setAdjLocation] = useState<WorkLocationType>('WFO');
  const [adjCaptureSource, setAdjCaptureSource] = useState<AttendanceCaptureSource>('manual');
  const [adjLate, setAdjLate] = useState(false);
  const [adjReason, setAdjReason] = useState('');

  const departments = useMemo(
    () => Array.from(new Set(employees.map((e) => e.department).filter(Boolean))).sort(),
    [employees]
  );

  const scopedAttendance = useMemo(() => {
    if (isElevated) return attendance;
    if (!currentEmployee) return [];
    return attendance.filter((a) => a.employeeId === currentEmployee.employeeId);
  }, [attendance, isElevated, currentEmployee]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedAttendance.filter((r) => {
      if (dateFilter) {
        if (r.date !== dateFilter) return false;
      } else if (monthFilter && !r.date.startsWith(monthFilter)) {
        return false;
      }
      if (employeeFilter !== 'ALL' && r.employeeId !== employeeFilter) return false;
      if (deptFilter !== 'ALL' && r.department !== deptFilter) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (locationFilter !== 'ALL' && r.workLocation !== locationFilter) return false;
      if (q && !r.employeeName.toLowerCase().includes(q) && !r.employeeId.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [scopedAttendance, dateFilter, monthFilter, employeeFilter, deptFilter, statusFilter, locationFilter, search]);

  const monthlySummary = useMemo(() => {
    const present = filtered.filter((r) => r.status === 'Present').length;
    const halfDay = filtered.filter((r) => r.status === 'Half Day').length;
    const onLeave = filtered.filter((r) => r.status === 'On Leave').length;
    const missedAbsent = filtered.filter((r) => r.status === 'Absent' || r.status === 'Missed' || r.missed).length;
    return { present, halfDay, onLeave, missedAbsent, total: filtered.length };
  }, [filtered]);

  function openAdjustmentModal(existing?: AttendanceRecord) {
    setFormError(null);
    if (existing) {
      setAdjEmpId(existing.employeeId);
      setAdjDate(existing.date);
      setAdjCheckIn(existing.checkIn || '');
      setAdjCheckOut(existing.checkOut || '');
      setAdjStatus(existing.status);
      setAdjLocation(existing.workLocation);
      setAdjCaptureSource(existing.attendanceSource || 'manual');
      setAdjLate(Boolean(existing.isLate));
      setAdjReason(existing.adjustmentReason || '');
    } else {
      setAdjEmpId(employees[0]?.employeeId || '');
      setAdjDate(dateFilter || today);
      setAdjCheckIn('09:15');
      setAdjCheckOut('18:15');
      setAdjStatus('Present');
      setAdjLocation('WFO');
      setAdjCaptureSource('manual');
      setAdjLate(false);
      setAdjReason('');
    }
    setModalOpen(true);
  }

  function computeMinutes(inStr: string, outStr: string): number | undefined {
    if (!inStr || !outStr || !inStr.includes(':') || !outStr.includes(':')) return undefined;
    const [ih, im] = inStr.split(':').map(Number);
    const [oh, om] = outStr.split(':').map(Number);
    const diff = oh * 60 + om - (ih * 60 + im);
    return diff > 0 ? diff : undefined;
  }

  async function handleSaveAdjustment(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const emp = employees.find((item) => item.employeeId === adjEmpId);
    if (!emp) {
      setFormError('Please select a valid employee.');
      return;
    }
    if (!adjReason.trim() || adjReason.trim().length < 5) {
      setFormError('A mandatory adjustment reason (at least 5 characters) is required for audit compliance.');
      return;
    }

    const shiftObj = shifts.find((s) => s.id === emp.shiftId);

    setSaving(true);
    try {
      await adjustAttendance({
        employeeId: emp.employeeId,
        employeeName: emp.fullName,
        department: emp.department,
        ownerUid: emp.uid,
        managerUid: emp.managerUid,
        date: adjDate,
        checkIn: adjStatus === 'Present' || adjStatus === 'Half Day' ? adjCheckIn || undefined : undefined,
        checkOut: adjStatus === 'Present' || adjStatus === 'Half Day' ? adjCheckOut || undefined : undefined,
        workingMinutes:
          adjStatus === 'Present' || adjStatus === 'Half Day' ? computeMinutes(adjCheckIn, adjCheckOut) : undefined,
        status: adjStatus,
        workLocation: adjLocation,
        workspaceId: emp.workspaceId,
        shiftId: emp.shiftId,
        shiftName: shiftObj?.name || 'Standard',
        source: 'Manual Adjustment',
        attendanceSource: adjCaptureSource,
        isLate: adjLate,
        adjustmentReason: adjReason.trim(),
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save attendance adjustment.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSyncNow() {
    setSyncing(true);
    try {
      await syncRazorpayX(`${monthFilter}-01`, today);
    } finally {
      setSyncing(false);
    }
  }

  function handleExportExcel() {
    if (!canExportExcel) return;
    exportWorkbookToXlsx({
      filename: `ARL_Attendance_${dateFilter || monthFilter}.xlsx`,
      title: `Attendance Register (${dateFilter || monthFilter})`,
      sheets: [
        {
          sheetName: 'Attendance',
          headers: ['Employee ID', 'Name', 'Department', 'Workspace', 'Shift', 'Date', 'Check-in', 'Check-out', 'Hours', 'Status', 'Location', 'Source', 'Capture'],
          rows: filtered.map((r) => [
            r.employeeId,
            r.employeeName,
            r.department,
            workspaces.find((w) => w.id === r.workspaceId)?.name || r.workspaceId || 'Greenhouse',
            r.shiftName || r.shiftId || 'Standard',
            r.date,
            r.checkIn || '—',
            r.checkOut || '—',
            formatMinutesToHours(r.workingMinutes),
            r.status,
            r.workLocation,
            r.source,
            r.attendanceSource || 'app',
          ]),
        },
      ],
      onExportAudit: logExportAudit,
    });
  }

  const statusTone = (status: AttendanceStatus) => {
    switch (status) {
      case 'Present':
        return 'bg-[#D8F3DC] text-[#1E4D33] border-[#74C69D]';
      case 'Half Day':
        return 'bg-[#FFF3B0] text-[#7A4A10] border-[#F4A261]';
      case 'On Leave':
        return 'bg-[#E9EFDC] text-[#1E241B] border-[#DCE3D2]';
      case 'Absent':
      case 'Missed':
        return 'bg-[#FFD6D6] text-[#7E2A17] border-[#E76F51]';
      case 'Holiday':
        return 'bg-[#FFF3B0] text-[#6B420D] border-[#E6D5A7]';
      default:
        return 'bg-[#F7F5EC] text-[#5B6352] border-[#DCE3D2]';
    }
  };

  return (
    <Layout title="Attendance" breadcrumbs={[{ label: 'Attendance Records' }]}>
      <div className="space-y-5">
        {/* Monthly Summary Strip + RazorpayX Adapter Status */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-xl p-4">
            <p className="text-[11px] text-[#5B6352] dark:text-[#A8B29D]">Present Days</p>
            <p className="mt-1 font-display text-xl font-bold text-[#1E4D33] dark:text-[#74C69D] tabular-nums">
              {monthlySummary.present}
            </p>
          </div>
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-xl p-4">
            <p className="text-[11px] text-[#5B6352] dark:text-[#A8B29D]">Half Days</p>
            <p className="mt-1 font-display text-xl font-bold text-[#9A5B12] tabular-nums">{monthlySummary.halfDay}</p>
          </div>
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-xl p-4">
            <p className="text-[11px] text-[#5B6352] dark:text-[#A8B29D]">On Leave</p>
            <p className="mt-1 font-display text-xl font-bold text-[#6B8F3A] tabular-nums">{monthlySummary.onLeave}</p>
          </div>
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-xl p-4">
            <p className="text-[11px] text-[#5B6352] dark:text-[#A8B29D]">Missed / Absent</p>
            <p className="mt-1 font-display text-xl font-bold text-[#A3251E] tabular-nums">{monthlySummary.missedAbsent}</p>
          </div>
          <div className="col-span-2 lg:col-span-1 bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-xl p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <p className="text-[11px] text-[#5B6352] dark:text-[#A8B29D]">RazorpayX Payroll</p>
              <span
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                  razorpayStatus?.configured ? 'bg-[#D8F3DC] text-[#1E4D33]' : 'bg-[#FFF3B0] text-[#7A4A10]'
                }`}
              >
                {razorpayStatus?.configured ? 'Configured' : 'Read-Only'}
              </span>
            </div>
            {isElevated && (
              <button
                type="button"
                disabled={syncing}
                onClick={handleSyncNow}
                className="mt-2 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E241B] bg-[#E9EFDC] hover:bg-[#DCE3D2] rounded-lg transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Syncing...' : 'Sync Now'}
              </button>
            )}
          </div>
        </div>

        {/* Filters & Table */}
        <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-[#DCE3D2] dark:border-[#30382B] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              {isElevated && (
                <div className="relative min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-[#5B6352] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Employee or ID..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-xs bg-[#F7F5EC] dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg w-full"
                  />
                </div>
              )}

              <input
                type="month"
                value={monthFilter}
                onChange={(e) => {
                  setMonthFilter(e.target.value);
                  setDateFilter('');
                }}
                className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg font-mono-tabular"
              />

              <div className="flex items-center gap-1">
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg font-mono-tabular"
                />
                {dateFilter && (
                  <button
                    type="button"
                    onClick={() => setDateFilter('')}
                    className="text-xs text-[#5B6352] hover:text-[#1E241B] px-1.5"
                  >
                    ×
                  </button>
                )}
              </div>

              {isElevated && (
                <>
                  <select
                    value={employeeFilter}
                    onChange={(e) => setEmployeeFilter(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg"
                  >
                    <option value="ALL">All Employees</option>
                    {employees.map((e) => (
                      <option key={e.employeeId} value={e.employeeId}>
                        {e.fullName} ({e.employeeId})
                      </option>
                    ))}
                  </select>

                  <select
                    value={deptFilter}
                    onChange={(e) => setDeptFilter(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg"
                  >
                    <option value="ALL">All Departments</option>
                    {departments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </>
              )}

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg"
              >
                <option value="ALL">All Statuses</option>
                <option value="Present">Present</option>
                <option value="Half Day">Half Day</option>
                <option value="On Leave">On Leave</option>
                <option value="Missed">Missed</option>
                <option value="Absent">Absent</option>
              </select>

              <select
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg"
              >
                <option value="ALL">All Locations</option>
                <option value="WFO">WFO</option>
                <option value="WFH">WFH</option>
                <option value="ON_SITE">ON_SITE</option>
                <option value="Leave">Leave</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              {canExportExcel && (
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1E241B] bg-[#E9EFDC] hover:bg-[#DCE3D2] rounded-lg transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[#6B8F3A]" />
                  Export .xlsx
                </button>
              )}

              {isElevated && (
                <button
                  type="button"
                  onClick={() => openAdjustmentModal()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Manual Entry
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F7F5EC]/70 dark:bg-[#26301B]/60 border-b border-[#DCE3D2] dark:border-[#30382B] text-[11px] font-semibold text-[#5B6352] dark:text-[#A8B29D] uppercase tracking-wider">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Check-in</th>
                  <th className="py-3 px-4">Check-out</th>
                  <th className="py-3 px-4">Hours</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4">Source / Capture</th>
                  {isElevated && <th className="py-3 px-4 text-right">Adjust</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3D2]/60 dark:divide-[#30382B]">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={isElevated ? 9 : 8} className="py-12 text-center text-[#5B6352]">
                      No attendance records match the active filters.
                    </td>
                  </tr>
                ) : (
                  filtered.slice(0, 120).map((rec) => (
                    <tr key={`${rec.employeeId}_${rec.date}`} className="hover:bg-[#F7F5EC]/50 dark:hover:bg-[#26301B]/30">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-semibold">{rec.employeeName}</p>
                        <p className="text-[11px] font-mono-tabular text-[#5B6352]">{rec.employeeId}</p>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">{rec.date}</td>
                      <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                        {rec.checkIn || '—'}
                        {rec.isLate && <span className="ml-1.5 text-[10px] text-[#9A5B12] font-semibold">(Late)</span>}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">{rec.checkOut || '—'}</td>
                      <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                        {formatMinutesToHours(rec.workingMinutes)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-medium ${statusTone(rec.status)}`}>
                          {rec.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-medium">{rec.workLocation}</td>
                      <td className="py-3 px-4 whitespace-nowrap text-[#5B6352]">
                        <span>{rec.source}</span>
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#F7F5EC] dark:bg-[#26301B] text-[10px] font-mono-tabular">
                          {rec.attendanceSource || 'app'}
                        </span>
                        {rec.regularised && (
                          <span className="ml-1 px-1.5 py-0.5 rounded bg-[#E9EFDC] text-[#1E4D33] text-[10px] font-semibold">
                            Regularised
                          </span>
                        )}
                      </td>
                      {isElevated && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openAdjustmentModal(rec)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#5B6352] hover:text-[#1E241B] hover:bg-[#E9EFDC] rounded-md"
                          >
                            <Edit2 className="w-3 h-3" />
                            Edit
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Manual Adjustment Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/45 p-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl shadow-xl max-w-md w-full p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3D2]">
              <h3 className="font-display text-sm font-bold">Manual Attendance Adjustment</h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-4 h-4 text-[#5B6352]" />
              </button>
            </div>
            <form onSubmit={handleSaveAdjustment} className="mt-4 space-y-3.5 text-xs">
              {formError && <div className="p-2.5 rounded-lg bg-[#FDF2F2] border border-[#F5C6C4] text-[#A3251E]">{formError}</div>}

              <div>
                <label className="block font-medium mb-1">Employee *</label>
                <select
                  value={adjEmpId}
                  onChange={(e) => setAdjEmpId(e.target.value)}
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                  required
                >
                  <option value="">Select Employee</option>
                  {employees.map((e) => (
                    <option key={e.employeeId} value={e.employeeId}>
                      {e.fullName} ({e.employeeId})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Date (IST) *</label>
                  <input
                    type="date"
                    value={adjDate}
                    onChange={(e) => setAdjDate(e.target.value)}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B] font-mono-tabular"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Status *</label>
                  <select
                    value={adjStatus}
                    onChange={(e) => setAdjStatus(e.target.value as AttendanceStatus)}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                  >
                    <option value="Present">Present</option>
                    <option value="Absent">Absent</option>
                    <option value="Half Day">Half Day</option>
                    <option value="On Leave">On Leave</option>
                    <option value="Missed">Missed</option>
                    <option value="Weekly Off">Weekly Off</option>
                    <option value="Holiday">Holiday</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium mb-1">Check-in</label>
                  <input
                    type="time"
                    value={adjCheckIn}
                    onChange={(e) => setAdjCheckIn(e.target.value)}
                    className="w-full px-2.5 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B] font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Check-out</label>
                  <input
                    type="time"
                    value={adjCheckOut}
                    onChange={(e) => setAdjCheckOut(e.target.value)}
                    className="w-full px-2.5 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B] font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Location</label>
                  <select
                    value={adjLocation}
                    onChange={(e) => setAdjLocation(e.target.value as WorkLocationType)}
                    className="w-full px-2.5 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                  >
                    <option value="WFO">WFO</option>
                    <option value="WFH">WFH</option>
                    <option value="ON_SITE">ON_SITE</option>
                    <option value="Leave">Leave</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium mb-1">Capture Source</label>
                <select
                  value={adjCaptureSource}
                  onChange={(e) => setAdjCaptureSource(e.target.value as AttendanceCaptureSource)}
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                >
                  <option value="manual">manual</option>
                  <option value="biometric">biometric</option>
                  <option value="app">app</option>
                </select>
              </div>

              <label className="flex items-center gap-2">
                <input type="checkbox" checked={adjLate} onChange={(e) => setAdjLate(e.target.checked)} />
                Mark as late check-in
              </label>

              <div>
                <label className="block font-medium mb-1">Mandatory Adjustment Reason *</label>
                <textarea
                  rows={2}
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="Explain why this manual correction is recorded..."
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                  required
                />
              </div>

              <div className="pt-3 border-t border-[#DCE3D2] flex justify-end gap-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 border border-[#DCE3D2] rounded-lg">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
};
