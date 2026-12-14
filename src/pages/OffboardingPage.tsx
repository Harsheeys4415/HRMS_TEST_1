import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  FileText,
  GitFork,
  Plus,
  UserMinus,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { DEFAULT_EXIT_CHECKLIST } from '../data/demoStore';
import { useApp } from '../context/AppContext';
import { ExitRecord } from '../types/hrms';
import { exportWorkbookToXlsx } from '../utils/exportUtils';
import { diffCalendarDaysIST, formatReadableDate } from '../utils/istDate';

export const OffboardingPage: React.FC = () => {
  const {
    canExportExcel,
    employees,
    assets,
    exits,
    companySettings,
    getAuthoritativeIST,
    saveExit,
    logExportAudit,
    addToast,
  } = useApp();

  const navigate = useNavigate();
  const todayIST = getAuthoritativeIST().dateStr;

  const [modalOpen, setModalOpen] = useState(false);
  const [empId, setEmpId] = useState('');
  const [exitType, setExitType] = useState<ExitRecord['exitType']>('Voluntary resignation');
  const [reasonCategory, setReasonCategory] = useState(
    companySettings.exitReasonCategories?.[0] || 'Better opportunity'
  );
  const [resignDate, setResignDate] = useState(todayIST);
  const [acceptDate, setAcceptDate] = useState(todayIST);
  const [noticeDays, setNoticeDays] = useState('30');
  const [manualLwd, setManualLwd] = useState('');
  const [regrettable, setRegrettable] = useState(true);

  const [cancelTarget, setCancelTarget] = useState<ExitRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const reasonOptions = companySettings.exitReasonCategories || [
    'Better opportunity',
    'Relocation',
    'Higher studies',
    'Personal reasons',
    'Probation non-confirmation',
    'Performance / Conduct',
  ];

  const activeEligibleEmployees = useMemo(
    () => employees.filter((e) => e.employmentStatus === 'Active'),
    [employees]
  );

  const servingNotice = useMemo(
    () => exits.filter((x) => x.status === 'Serving notice'),
    [exits]
  );

  const archivedExits = useMemo(
    () => exits.filter((x) => x.status !== 'Serving notice'),
    [exits]
  );

  const handleInitiateExit = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((item) => item.employeeId === empId);
    if (!emp || !manualLwd) return;

    const exitRec: ExitRecord = {
      id: `EXT-${Date.now().toString().slice(-6)}`,
      employeeId: emp.employeeId,
      employeeName: emp.fullName,
      department: emp.department,
      exitType,
      exitReasonCategory: reasonCategory,
      resignationDate: resignDate,
      acceptedDate: acceptDate,
      noticePeriodDays: Number(noticeDays) || 0,
      lastWorkingDay: manualLwd, // Mandatory manual entry
      isRegrettableAttrition: regrettable,
      status: 'Serving notice',
      exitChecklist: DEFAULT_EXIT_CHECKLIST.map((item) => ({ ...item, done: false })),
    };

    await saveExit(exitRec);
    setModalOpen(false);
    setManualLwd('');
  };

  const handleToggleChecklist = async (exitRec: ExitRecord, itemId: string) => {
    const nextList = exitRec.exitChecklist.map((c) => (c.id === itemId ? { ...c, done: !c.done } : c));
    await saveExit({ ...exitRec, exitChecklist: nextList });
  };

  const handleCompleteOffboarding = async (exitRec: ExitRecord) => {
    const reports = employees.filter(
      (e) => e.reportingManagerId === exitRec.employeeId && e.employmentStatus !== 'Inactive'
    );
    if (reports.length > 0) {
      addToast({
        type: 'error',
        title: 'Direct Reports Must Be Reassigned First',
        message: `${reports.length} team member(s) still report to ${exitRec.employeeName}. Move them in The Roots before completing offboarding.`,
      });
      return;
    }

    const unreturned = assets.filter(
      (a) => a.assignedEmployeeId === exitRec.employeeId && a.status === 'Assigned'
    );
    if (unreturned.length > 0) {
      addToast({
        type: 'error',
        title: 'Unreturned Assets Pending',
        message: `${unreturned.map((a) => a.assetCode).join(', ')} must be marked returned in Launchpad Assets Register.`,
      });
      return;
    }

    await saveExit(
      {
        ...exitRec,
        status: 'Exited',
        relievingLetterRef: `ARL-REL-${exitRec.employeeId}`,
        experienceLetterRef: `ARL-EXP-${exitRec.employeeId}`,
      },
      {
        id: `CM-EXT-${Date.now().toString().slice(-6)}`,
        employeeId: exitRec.employeeId,
        date: exitRec.lastWorkingDay,
        title: `Offboarded (${exitRec.exitType})`,
        detail: `Last working day ${exitRec.lastWorkingDay}. Access revoked & letters archived.`,
        category: 'exit',
      }
    );
  };

  const handleExportOffboarding = () => {
    if (!canExportExcel) return;
    exportWorkbookToXlsx({
      filename: `ARL_Offboarding_${todayIST}.xlsx`,
      title: 'AgResearch Labs Offboarding & Attrition Register',
      sheets: [
        {
          sheetName: 'Exits',
          headers: ['Exit ID', 'Employee', 'Department', 'Exit Type', 'Reason', 'LWD', 'Notice Days', 'Regrettable', 'Status', 'Relieving Ref'],
          rows: exits.map((x) => [
            x.id,
            x.employeeName,
            x.department,
            x.exitType,
            x.exitReasonCategory,
            x.lastWorkingDay,
            x.noticePeriodDays,
            x.isRegrettableAttrition ? 'Yes' : 'No',
            x.status,
            x.relievingLetterRef || '—',
          ]),
        },
      ],
      onExportAudit: logExportAudit,
    });
  };

  return (
    <Layout title="Offboarding" breadcrumbs={[{ label: 'Serving Notice, Handover & Exit Archive' }]}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs">
            <span className="px-3 py-1.5 rounded-full bg-[#FFF3B0] text-[#7A4A10] font-semibold">
              {servingNotice.length} Serving Notice
            </span>
            <span className="px-3 py-1.5 rounded-full bg-white dark:bg-[#20251C] border border-[#DCE3D2] font-semibold">
              {archivedExits.length} Completed / Cancelled
            </span>
          </div>

          <div className="flex items-center gap-2">
            {canExportExcel && (
              <button
                type="button"
                onClick={handleExportOffboarding}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#E9EFDC] hover:bg-[#DCE3D2] rounded-lg"
              >
                <Download className="w-3.5 h-3.5 text-[#6B8F3A]" />
                Export .xlsx
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEmpId(activeEligibleEmployees[0]?.employeeId || '');
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              Initiate Exit
            </button>
          </div>
        </div>

        {/* Serving Notice Cards */}
        <div className="space-y-4">
          {servingNotice.length === 0 ? (
            <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl p-8 text-center text-xs text-[#5B6352]">
              No team members are currently serving notice.
            </div>
          ) : (
            servingNotice.map((exitRec) => {
              const daysRemaining = diffCalendarDaysIST(todayIST, exitRec.lastWorkingDay);
              const isAlertWindow = daysRemaining <= 7;
              const openReports = employees.filter(
                (e) => e.reportingManagerId === exitRec.employeeId && e.employmentStatus !== 'Inactive'
              );
              const unreturned = assets.filter(
                (a) => a.assignedEmployeeId === exitRec.employeeId && a.status === 'Assigned'
              );

              return (
                <div
                  key={exitRec.id}
                  className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-bold">{exitRec.employeeName}</h3>
                        <span className="px-2 py-0.5 rounded bg-[#FFF3B0] text-[#7A4A10] text-[11px] font-semibold">
                          {exitRec.exitType}
                        </span>
                        {isAlertWindow && (
                          <span className="px-2 py-0.5 rounded bg-[#FFD6D6] text-[#7E2A17] text-[11px] font-semibold">
                            LWD in {Math.max(0, daysRemaining)}d
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#5B6352] mt-0.5">
                        {exitRec.department} · Reason: {exitRec.exitReasonCategory} · Manual LWD:{' '}
                        <span className="font-mono-tabular font-semibold text-[#1E241B]">
                          {formatReadableDate(exitRec.lastWorkingDay)}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCancelTarget(exitRec);
                          setCancelReason('');
                        }}
                        className="px-3 py-1.5 text-xs font-medium border border-[#DCE3D2] rounded-lg hover:bg-[#F7F5EC]"
                      >
                        Cancel Exit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCompleteOffboarding(exitRec)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Complete Offboarding
                      </button>
                    </div>
                  </div>

                  {/* Blockers Warning */}
                  {(openReports.length > 0 || unreturned.length > 0) && (
                    <div className="p-3 rounded-xl bg-[#FDF2F2] border border-[#F5C6C4] text-xs text-[#A3251E] flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        {openReports.length > 0 && (
                          <p className="font-semibold flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Blocker: {openReports.length} direct report(s) must be reassigned in The Roots first.
                          </p>
                        )}
                        {unreturned.length > 0 && (
                          <p className="font-semibold flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Unreturned Assets: {unreturned.map((a) => `${a.assetCode} (${a.brandModel})`).join(', ')}
                          </p>
                        )}
                      </div>
                      {openReports.length > 0 && (
                        <button
                          type="button"
                          onClick={() => navigate('/roots')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#F5C6C4] rounded-md font-semibold"
                        >
                          <GitFork className="w-3 h-3" />
                          Open The Roots
                        </button>
                      )}
                    </div>
                  )}

                  {/* Exit Checklist */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {exitRec.exitChecklist.map((item) => (
                      <label
                        key={item.id}
                        className="flex items-center gap-2 p-2.5 rounded-lg bg-[#F7F5EC] dark:bg-[#26301B] text-xs cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={item.done}
                          onChange={() => void handleToggleChecklist(exitRec, item.id)}
                        />
                        <span className={item.done ? 'line-through text-[#5B6352]' : ''}>{item.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Exit Archive & Letters */}
        {archivedExits.length > 0 && (
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE3D2] flex items-center gap-2">
              <Archive className="w-4 h-4 text-[#6B8F3A]" />
              <h3 className="font-display text-sm font-bold">Offboarding Archive & Letters</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F5EC] border-b border-[#DCE3D2] text-[#5B6352]">
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Type & Reason</th>
                    <th className="py-3 px-4">LWD</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Relieving / Experience Refs</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3D2]/60">
                  {archivedExits.map((x) => (
                    <tr key={x.id}>
                      <td className="py-3 px-4 font-semibold">{x.employeeName}</td>
                      <td className="py-3 px-4">
                        {x.exitType} · {x.exitReasonCategory}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular">{x.lastWorkingDay}</td>
                      <td className="py-3 px-4 font-semibold">{x.status}</td>
                      <td className="py-3 px-4 font-mono-tabular text-[#5B6352]">
                        {x.relievingLetterRef ? (
                          <span className="inline-flex items-center gap-1">
                            <FileText className="w-3.5 h-3.5 text-[#6B8F3A]" />
                            {x.relievingLetterRef} / {x.experienceLetterRef}
                          </span>
                        ) : (
                          x.cancelReason || '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Initiate Exit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/45 p-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl shadow-xl max-w-md w-full p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3D2]">
              <h3 className="font-display text-sm font-bold flex items-center gap-2">
                <UserMinus className="w-4 h-4 text-[#A3251E]" />
                Initiate Exit Record
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-4 h-4 text-[#5B6352]" />
              </button>
            </div>
            <form onSubmit={handleInitiateExit} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Employee *</label>
                <select required value={empId} onChange={(e) => setEmpId(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white">
                  {activeEligibleEmployees.map((e) => (
                    <option key={e.employeeId} value={e.employeeId}>
                      {e.fullName} ({e.department})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Exit Type</label>
                  <select value={exitType} onChange={(e) => setExitType(e.target.value as ExitRecord['exitType'])} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white">
                    <option value="Voluntary resignation">Voluntary resignation</option>
                    <option value="Probation exit">Probation exit</option>
                    <option value="Termination">Termination</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Reason Category</label>
                  <select value={reasonCategory} onChange={(e) => setReasonCategory(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white">
                    {reasonOptions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Resignation Date</label>
                  <input type="date" value={resignDate} onChange={(e) => setResignDate(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Accepted Date</label>
                  <input type="date" value={acceptDate} onChange={(e) => setAcceptDate(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Notice Period (Record Only)</label>
                  <input type="number" value={noticeDays} onChange={(e) => setNoticeDays(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Last Working Day (Manual) *</label>
                  <input required type="date" value={manualLwd} onChange={(e) => setManualLwd(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular" />
                </div>
              </div>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={regrettable} onChange={(e) => setRegrettable(e.target.checked)} />
                Mark as regrettable attrition (for Pulse Analytics)
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 border border-[#DCE3D2] rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#A3251E] rounded-lg">
                  Confirm Serving Notice
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel Exit Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/45 p-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl shadow-xl max-w-md w-full p-5">
            <h3 className="font-display text-sm font-bold">Cancel Exit · {cancelTarget.employeeName}</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await saveExit({ ...cancelTarget, status: 'Cancelled', cancelReason: cancelReason.trim() });
                setCancelTarget(null);
              }}
              className="mt-3 space-y-3 text-xs"
            >
              <label className="block font-medium">Reason for Retraction / Cancellation *</label>
              <input
                required
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Employee retained / resignation withdrawn..."
                className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCancelTarget(null)} className="px-4 py-2 border border-[#DCE3D2] rounded-lg">
                  Back
                </button>
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#6B8F3A] rounded-lg">
                  Restore Active Status
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
};
