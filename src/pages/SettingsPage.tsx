import React, { useMemo, useState } from 'react';
import {
  Building2,
  CalendarClock,
  Clock3,
  Download,
  History,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  ShieldCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { useApp } from '../context/AppContext';
import { DayName, LeaveCode, ShiftConfig, UserRole, Workspace } from '../types/hrms';
import { exportWorkbookToXlsx } from '../utils/exportUtils';
import { formatTimestampIST } from '../utils/istDate';
import { validateShiftConfig } from '../utils/workSchedule';

type SettingsTab =
  | 'attendance'
  | 'workspaces'
  | 'leave'
  | 'people_proxies'
  | 'launchpad'
  | 'offboarding'
  | 'integrations'
  | 'audit';

const ALL_DAYS: DayName[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const SettingsPage: React.FC = () => {
  const {
    currentEmployee,
    canExportExcel,
    companySettings,
    workspaces,
    shifts,
    leaveTypes,
    users,
    employees,
    pcProxies,
    preOnboardingFields,
    assetTypes,
    auditLogs,
    syncLogs,
    razorpayStatus,
    getAuthoritativeIST,
    saveSettings,
    saveWorkspace,
    saveShift,
    saveLeaveType,
    updateUserRole,
    savePcProxy,
    savePreOnboardingFields,
    saveAssetType,
    syncRazorpayX,
    logExportAudit,
    addToast,
  } = useApp();

  const todayIST = getAuthoritativeIST().dateStr;
  const [activeTab, setActiveTab] = useState<SettingsTab>('attendance');
  const [formSettings, setFormSettings] = useState(() => ({ ...companySettings }));

  // New Workspace State
  const [wsName, setWsName] = useState('');
  const [wsType, setWsType] = useState<Workspace['type']>('Hybrid');
  const [wsAddress, setWsAddress] = useState('');

  // New Shift State
  const [shiftName, setShiftName] = useState('');
  const [shiftOpens, setShiftOpens] = useState('09:00');
  const [shiftStart, setShiftStart] = useState('09:30');
  const [shiftDeadline, setShiftDeadline] = useState('11:00');
  const [shiftEnd, setShiftEnd] = useState('18:30');
  const [shiftOffDays, setShiftOffDays] = useState<DayName[]>(['Sunday']);

  // P&C Proxy State
  const [pcProxyEmpId, setPcProxyEmpId] = useState('');
  const [pcProxyStart, setPcProxyStart] = useState(todayIST);
  const [pcProxyEnd, setPcProxyEnd] = useState(todayIST);
  const [pcProxyIncludeCtc, setPcProxyIncludeCtc] = useState(false);

  // Asset Type State
  const [newAssetTypeName, setNewAssetTypeName] = useState('');

  // Audit filter
  const [auditSearch, setAuditSearch] = useState('');

  const handleSaveCompanySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveSettings(formSettings);
  };

  const handleAddWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsName.trim()) return;
    await saveWorkspace({
      id: `ws_${Date.now().toString().slice(-5)}`,
      name: wsName.trim(),
      type: wsType,
      address: wsAddress.trim() || undefined,
      active: true,
    });
    setWsName('');
    setWsAddress('');
  };

  const handleAddShift = async (e: React.FormEvent) => {
    e.preventDefault();
    const candidate: ShiftConfig = {
      id: `shift_${Date.now().toString().slice(-5)}`,
      name: shiftName.trim(),
      checkInOpens: shiftOpens,
      startTime: shiftStart,
      checkInDeadline: shiftDeadline,
      endTime: shiftEnd,
      weeklyOffDays: shiftOffDays,
      allowedWorkspaces: workspaces.map((w) => w.id),
      active: true,
    };
    const err = validateShiftConfig(candidate);
    if (err) {
      addToast({ type: 'error', title: 'Invalid Shift Timings', message: err });
      return;
    }
    await saveShift(candidate);
    setShiftName('');
  };

  const handleAssignPcProxy = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((item) => item.employeeId === pcProxyEmpId);
    if (!emp) return;
    await savePcProxy({
      id: `PCP-${Date.now().toString().slice(-5)}`,
      proxyEmployeeId: emp.employeeId,
      proxyName: emp.fullName,
      startDate: pcProxyStart,
      endDate: pcProxyEnd,
      includeCtc: pcProxyIncludeCtc,
      active: true,
      createdBy: currentEmployee?.fullName || 'P&C Admin',
    });
    setPcProxyEmpId('');
  };

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        l.actorEmail.toLowerCase().includes(q)
    );
  }, [auditLogs, auditSearch]);

  const handleExportAuditLog = () => {
    if (!canExportExcel) return;
    exportWorkbookToXlsx({
      filename: `ARL_Audit_Log_${todayIST}.xlsx`,
      title: 'AgResearch Labs Immutable Audit Log',
      sheets: [
        {
          sheetName: 'Audit Log',
          headers: ['Timestamp', 'Actor', 'Action', 'Target', 'Details'],
          rows: filteredAuditLogs.map((l) => [
            formatTimestampIST(l.timestamp),
            l.actorEmail,
            l.action,
            `${l.targetCollection}/${l.targetId}`,
            l.details,
          ]),
        },
      ],
      onExportAudit: logExportAudit,
    });
  };

  return (
    <Layout title="P&C Settings" breadcrumbs={[{ label: 'Policies, Workspaces, Roles & Audit Log' }]}>
      <div className="space-y-5">
        {/* Settings Tabs */}
        <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-xl p-1.5 flex items-center gap-1 overflow-x-auto">
          {[
            { id: 'attendance' as const, label: 'Daily Patch & Slabs', icon: Clock3 },
            { id: 'workspaces' as const, label: 'Workspaces & Shifts', icon: Building2 },
            { id: 'leave' as const, label: 'Time Off Policies', icon: CalendarClock },
            { id: 'people_proxies' as const, label: 'Roles & P&C Proxy', icon: Users },
            { id: 'launchpad' as const, label: 'Launchpad Config', icon: Rocket },
            { id: 'offboarding' as const, label: 'Offboarding Config', icon: UserMinus },
            { id: 'integrations' as const, label: 'RazorpayX', icon: RefreshCw },
            { id: 'audit' as const, label: 'Audit Log', icon: History },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'bg-[#6B8F3A] text-white'
                    : 'text-[#5B6352] hover:bg-[#F7F5EC] dark:hover:bg-[#26301B]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* 1. ATTENDANCE & COMPLIANCE */}
        {activeTab === 'attendance' && (
          <form
            onSubmit={handleSaveCompanySettings}
            className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl p-6 space-y-4 text-xs"
          >
            <h3 className="font-display text-sm font-bold">Daily Patch & Hybrid Compliance Rules</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block font-medium mb-1">Monthly Extra WFH Limit</label>
                <input
                  type="number"
                  value={formSettings.monthlyExtraWfhLimit ?? 2}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, monthlyExtraWfhLimit: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Monthly Regularisation Cap</label>
                <input
                  type="number"
                  value={formSettings.monthlyRegularisationLimit ?? 3}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, monthlyRegularisationLimit: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Undo / Switch Window (Minutes)</label>
                <input
                  type="number"
                  value={formSettings.undoWindowMinutes ?? 5}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, undoWindowMinutes: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F7F5EC] border border-[#DCE3D2] text-[#5B6352]">
              Greenhouse Hybrid Rule: Mon/Wed/Fri WFO, Tue/Thu WFH; 2nd & 4th Saturdays Off; 1st/3rd/5th Saturdays WFH; Thursdays in 2nd/4th Saturday weeks auto-convert to WFO.
            </div>
            <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#6B8F3A] rounded-lg">
              <Save className="w-3.5 h-3.5" />
              Save Rules
            </button>
          </form>
        )}

        {/* 2. WORKSPACES & SHIFTS */}
        {activeTab === 'workspaces' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
            <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl p-5 space-y-4">
              <h3 className="font-display text-sm font-bold">Workspaces (Greenhouse / Farms)</h3>
              <div className="space-y-2">
                {workspaces.map((ws) => (
                  <div key={ws.id} className="p-3 rounded-xl bg-[#F7F5EC] border border-[#DCE3D2] flex items-center justify-between">
                    <div>
                      <p className="font-bold">{ws.name}</p>
                      <p className="text-[11px] text-[#5B6352]">{ws.type} · {ws.address || 'ARL Facility'}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-[#E9EFDC] text-[#1E4D33] font-semibold">
                      {ws.active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                ))}
              </div>
              <form onSubmit={handleAddWorkspace} className="pt-3 border-t border-[#DCE3D2] space-y-2.5">
                <p className="font-semibold">Add Workspace</p>
                <div className="grid grid-cols-2 gap-2">
                  <input required type="text" placeholder="Name (e.g., Farm 3)" value={wsName} onChange={(e) => setWsName(e.target.value)} className="px-3 py-2 border border-[#DCE3D2] rounded-lg" />
                  <select value={wsType} onChange={(e) => setWsType(e.target.value as Workspace['type'])} className="px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white">
                    <option value="Hybrid">Hybrid</option>
                    <option value="On-site">On-site</option>
                  </select>
                </div>
                <input type="text" placeholder="Address / Location" value={wsAddress} onChange={(e) => setWsAddress(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg" />
                <button type="submit" className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-[#6B8F3A] rounded-lg">
                  <Plus className="w-3.5 h-3.5" />
                  Add Workspace
                </button>
              </form>
            </div>

            <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl p-5 space-y-4">
              <h3 className="font-display text-sm font-bold">Shifts & Weekly Offs</h3>
              <div className="space-y-2">
                {shifts.map((sh) => (
                  <div key={sh.id} className="p-3 rounded-xl bg-[#F7F5EC] border border-[#DCE3D2] flex items-center justify-between">
                    <div>
                      <p className="font-bold">{sh.name}</p>
                      <p className="font-mono-tabular text-[11px] text-[#5B6352]">
                        Opens {sh.checkInOpens} · {sh.startTime}–{sh.endTime} · Deadline {sh.checkInDeadline}
                      </p>
                      <p className="text-[10px] text-[#5B6352]">Weekly Off: {sh.weeklyOffDays.join(', ')}</p>
                    </div>
                  </div>
                ))}
              </div>
              <form onSubmit={handleAddShift} className="pt-3 border-t border-[#DCE3D2] space-y-2.5">
                <p className="font-semibold">Add Shift (Supports Overnight & Farm Weekly Offs)</p>
                <input required type="text" placeholder="Shift Name (e.g., Night Farm)" value={shiftName} onChange={(e) => setShiftName(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg" />
                <div className="grid grid-cols-4 gap-2">
                  <div>
                    <label className="text-[10px] text-[#5B6352]">Opens</label>
                    <input type="time" value={shiftOpens} onChange={(e) => setShiftOpens(e.target.value)} className="w-full px-2 py-1.5 border border-[#DCE3D2] rounded-lg font-mono-tabular" />
                  </div>
                  <div>
                    <label className="text-[10px] text-[#5B6352]">Start</label>
                    <input type="time" value={shiftStart} onChange={(e) => setShiftStart(e.target.value)} className="w-full px-2 py-1.5 border border-[#DCE3D2] rounded-lg font-mono-tabular" />
                  </div>
                  <div>
                    <label className="text-[10px] text-[#5B6352]">Deadline</label>
                    <input type="time" value={shiftDeadline} onChange={(e) => setShiftDeadline(e.target.value)} className="w-full px-2 py-1.5 border border-[#DCE3D2] rounded-lg font-mono-tabular" />
                  </div>
                  <div>
                    <label className="text-[10px] text-[#5B6352]">End</label>
                    <input type="time" value={shiftEnd} onChange={(e) => setShiftEnd(e.target.value)} className="w-full px-2 py-1.5 border border-[#DCE3D2] rounded-lg font-mono-tabular" />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {ALL_DAYS.map((day) => (
                    <label key={day} className="inline-flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={shiftOffDays.includes(day)}
                        onChange={() =>
                          setShiftOffDays((prev) =>
                            prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
                          )
                        }
                      />
                      <span>{day.slice(0, 3)}</span>
                    </label>
                  ))}
                </div>
                <button type="submit" className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-[#6B8F3A] rounded-lg">
                  <Plus className="w-3.5 h-3.5" />
                  Add Shift
                </button>
              </form>
            </div>
          </div>
        )}

        {/* 3. TIME OFF POLICIES */}
        {activeTab === 'leave' && (
          <div className="space-y-4 text-xs">
            <form
              onSubmit={handleSaveCompanySettings}
              className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
            >
              <div>
                <label className="block font-medium mb-1">Max Backdated Leave Days (Blank = Unlimited)</label>
                <input
                  type="number"
                  value={formSettings.maxLeaveDaysBack ?? ''}
                  onChange={(e) =>
                    setFormSettings({
                      ...formSettings,
                      maxLeaveDaysBack: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                  placeholder="Unlimited"
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Monthly Accrual Day (IST)</label>
                <input
                  type="number"
                  min={1}
                  max={28}
                  value={formSettings.creditDayOfMonth ?? 1}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, creditDayOfMonth: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular"
                />
              </div>
              <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#6B8F3A] rounded-lg">
                Save Policy Settings
              </button>
            </form>

            <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F7F5EC] border-b border-[#DCE3D2] text-[#5B6352]">
                    <th className="py-3 px-4">Leave Type</th>
                    <th className="py-3 px-4">Monthly Credit</th>
                    <th className="py-3 px-4">Year-End Rule</th>
                    <th className="py-3 px-4">Status (Toggle)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3D2]/60">
                  {(Object.keys(leaveTypes) as LeaveCode[]).map((code) => {
                    const lt = leaveTypes[code];
                    return (
                      <tr key={code}>
                        <td className="py-3 px-4 font-semibold">
                          {lt.name}
                          {lt.parkedPlaceholder && (
                            <span className="ml-2 px-1.5 py-0.5 rounded bg-[#FFF3B0] text-[#7A4A10] text-[10px]">
                              Configurable Placeholder
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular">{lt.monthlyCredit} / mo</td>
                        <td className="py-3 px-4 text-[#5B6352]">
                          {lt.yearEndExpiry ? 'Expires Dec 31' : lt.maxAccumulationLimit ? `Carry cap ${lt.maxAccumulationLimit}d` : 'Fixed / No carry'}
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => void saveLeaveType({ ...lt, active: !lt.active })}
                            className={`px-3 py-1 rounded-full text-[11px] font-semibold ${
                              lt.active ? 'bg-[#D8F3DC] text-[#1E4D33]' : 'bg-[#F7F5EC] text-[#5B6352]'
                            }`}
                          >
                            {lt.active ? 'Active' : 'Disabled'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 4. PEOPLE, ROLES & P&C PROXY */}
        {activeTab === 'people_proxies' && (
          <div className="space-y-5 text-xs">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <form
                onSubmit={handleAssignPcProxy}
                className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl p-5 space-y-3"
              >
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#6B8F3A]" />
                  <h3 className="font-display text-sm font-bold">Delegate P&C Proxy (Single P&C Admin Cover)</h3>
                </div>
                <select required value={pcProxyEmpId} onChange={(e) => setPcProxyEmpId(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white">
                  <option value="">Select ARL member...</option>
                  {employees.map((e) => (
                    <option key={e.employeeId} value={e.employeeId}>
                      {e.fullName} ({e.department})
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-3">
                  <input type="date" required value={pcProxyStart} onChange={(e) => setPcProxyStart(e.target.value)} className="px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular" />
                  <input type="date" required value={pcProxyEnd} onChange={(e) => setPcProxyEnd(e.target.value)} className="px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular" />
                </div>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={pcProxyIncludeCtc} onChange={(e) => setPcProxyIncludeCtc(e.target.checked)} />
                  Allow access to CTC & Compensation metrics while proxying
                </label>
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#6B8F3A] rounded-lg">
                  Activate P&C Proxy
                </button>
              </form>

              <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl p-5 space-y-3">
                <h3 className="font-display text-sm font-bold">Active & Historical P&C Proxies</h3>
                {pcProxies.length === 0 ? (
                  <p className="text-[#5B6352]">No P&C proxy currently assigned.</p>
                ) : (
                  <div className="space-y-2">
                    {pcProxies.map((p) => (
                      <div key={p.id} className="p-3 rounded-xl bg-[#F7F5EC] border border-[#DCE3D2] flex items-center justify-between">
                        <div>
                          <p className="font-bold">{p.proxyName}</p>
                          <p className="font-mono-tabular text-[11px] text-[#5B6352]">
                            {p.startDate} to {p.endDate} · {p.includeCtc ? 'With CTC' : 'No CTC'}
                          </p>
                        </div>
                        {p.active && !p.revokedAt && (
                          <button
                            type="button"
                            onClick={() => void savePcProxy({ ...p, active: false, revokedAt: todayIST })}
                            className="px-2.5 py-1 text-[11px] text-[#A3251E] border border-[#F5C6C4] rounded-md"
                          >
                            Revoke Now
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#DCE3D2]">
                <h3 className="font-display text-sm font-bold">
                  Access Roles (Single P&C Admin Rule Enforced · Leadership Viewer Toggles)
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F7F5EC] border-b border-[#DCE3D2] text-[#5B6352]">
                      <th className="py-2.5 px-4">User</th>
                      <th className="py-2.5 px-4">Email</th>
                      <th className="py-2.5 px-4">Role</th>
                      <th className="py-2.5 px-4">Leadership Viewer</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE3D2]/60">
                    {users.map((u) => (
                      <tr key={u.uid}>
                        <td className="py-2.5 px-4 font-semibold">{u.displayName}</td>
                        <td className="py-2.5 px-4 text-[#5B6352]">{u.email}</td>
                        <td className="py-2.5 px-4">
                          <select
                            value={u.role}
                            onChange={(e) =>
                              void updateUserRole(u, e.target.value as UserRole, u.employeeId, u.isLeadershipViewer)
                            }
                            className="px-2 py-1 border border-[#DCE3D2] rounded bg-white"
                          >
                            <option value="ADMIN">ADMIN (Founder)</option>
                            <option value="HR">HR (Single P&C Admin)</option>
                            <option value="FINANCE_ADMIN">FINANCE_ADMIN</option>
                            <option value="EMPLOYEE">EMPLOYEE</option>
                          </select>
                        </td>
                        <td className="py-2.5 px-4">
                          <button
                            type="button"
                            onClick={() =>
                              void updateUserRole(u, u.role, u.employeeId, !u.isLeadershipViewer)
                            }
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                              u.isLeadershipViewer ? 'bg-[#D8F3DC] text-[#1E4D33]' : 'bg-[#F7F5EC] text-[#5B6352]'
                            }`}
                          >
                            {u.isLeadershipViewer ? 'Pulse Read-Only Enabled' : 'Standard'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 5. LAUNCHPAD CONFIG */}
        {activeTab === 'launchpad' && (
          <div className="space-y-5 text-xs">
            <form
              onSubmit={handleSaveCompanySettings}
              className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
            >
              <div>
                <label className="block font-medium mb-1">Employee ID Prefix</label>
                <input
                  type="text"
                  value={formSettings.employeeIdPrefix || 'ARL'}
                  onChange={(e) => setFormSettings({ ...formSettings, employeeIdPrefix: e.target.value })}
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Default Probation (Months)</label>
                <input
                  type="number"
                  value={formSettings.defaultProbationMonths ?? 3}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, defaultProbationMonths: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular"
                />
              </div>
              <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#6B8F3A] rounded-lg">
                Save Launchpad Defaults
              </button>
            </form>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl p-5 space-y-3">
                <h3 className="font-display text-sm font-bold">Configurable Pre-Onboarding Form Fields</h3>
                <div className="space-y-1.5 max-h-72 overflow-y-auto">
                  {preOnboardingFields.map((f) => (
                    <div key={f.key} className="p-2.5 rounded-lg bg-[#F7F5EC] border border-[#DCE3D2] flex items-center justify-between">
                      <span className="font-medium">{f.label}</span>
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={f.required}
                            onChange={() =>
                              void savePreOnboardingFields(
                                preOnboardingFields.map((x) => (x.key === f.key ? { ...x, required: !x.required } : x))
                              )
                            }
                          />
                          Req
                        </label>
                        <label className="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={f.enabled}
                            onChange={() =>
                              void savePreOnboardingFields(
                                preOnboardingFields.map((x) => (x.key === f.key ? { ...x, enabled: !x.enabled } : x))
                              )
                            }
                          />
                          On
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl p-5 space-y-3">
                <h3 className="font-display text-sm font-bold">Configurable Asset Types</h3>
                <div className="flex flex-wrap gap-2">
                  {assetTypes.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => void saveAssetType({ ...t, active: !t.active })}
                      className={`px-3 py-1.5 rounded-lg border font-medium ${
                        t.active ? 'bg-[#E9EFDC] border-[#6B8F3A]' : 'bg-[#F7F5EC] border-[#DCE3D2] text-[#5B6352]'
                      }`}
                    >
                      {t.name} ({t.active ? 'On' : 'Off'})
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newAssetTypeName.trim()) return;
                    await saveAssetType({
                      id: `at_${Date.now().toString().slice(-4)}`,
                      name: newAssetTypeName.trim(),
                      active: true,
                    });
                    setNewAssetTypeName('');
                  }}
                  className="flex gap-2 pt-2"
                >
                  <input
                    type="text"
                    placeholder="Add Asset Type (e.g., Farm Tablet)"
                    value={newAssetTypeName}
                    onChange={(e) => setNewAssetTypeName(e.target.value)}
                    className="flex-1 px-3 py-2 border border-[#DCE3D2] rounded-lg"
                  />
                  <button type="submit" className="px-3 py-2 font-semibold text-white bg-[#6B8F3A] rounded-lg">
                    Add
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* 6. OFFBOARDING CONFIG */}
        {activeTab === 'offboarding' && (
          <form
            onSubmit={handleSaveCompanySettings}
            className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl p-6 space-y-4 text-xs"
          >
            <h3 className="font-display text-sm font-bold">Configurable Exit Reason Categories (Comma-Separated)</h3>
            <input
              type="text"
              value={(formSettings.exitReasonCategories || []).join(', ')}
              onChange={(e) =>
                setFormSettings({
                  ...formSettings,
                  exitReasonCategories: e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg"
            />
            <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#6B8F3A] rounded-lg">
              Save Exit Reasons
            </button>
          </form>
        )}

        {/* 7. RAZORPAYX INTEGRATIONS */}
        {activeTab === 'integrations' && (
          <div className="space-y-4 text-xs">
            <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-sm font-bold">RazorpayX Payroll (Read-Only Attendance/CTC Hook)</h3>
                <p className="text-[#5B6352] mt-0.5">
                  Status: {razorpayStatus?.configured ? 'Configured' : 'Requires server env vars RAZORPAYX_PAYROLL_API_ID & KEY'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void syncRazorpayX(`${todayIST.slice(0, 7)}-01`, todayIST)}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#6B8F3A] rounded-lg"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Trigger Sync Check
              </button>
            </div>
            <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F7F5EC] border-b border-[#DCE3D2] text-[#5B6352]">
                    <th className="py-2.5 px-4">Timestamp</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Message</th>
                    <th className="py-2.5 px-4">Triggered By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3D2]/60">
                  {syncLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2.5 px-4 font-mono-tabular">{formatTimestampIST(l.timestamp)}</td>
                      <td className="py-2.5 px-4 font-semibold">{l.status}</td>
                      <td className="py-2.5 px-4">{l.message}</td>
                      <td className="py-2.5 px-4 text-[#5B6352]">{l.triggeredBy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 8. IMMUTABLE AUDIT LOG */}
        {activeTab === 'audit' && (
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl overflow-hidden text-xs">
            <div className="p-4 border-b border-[#DCE3D2] flex flex-wrap items-center justify-between gap-3">
              <input
                type="text"
                placeholder="Search action, actor email, or details..."
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                className="px-3 py-2 border border-[#DCE3D2] rounded-lg min-w-[260px]"
              />
              {canExportExcel && (
                <button
                  type="button"
                  onClick={handleExportAuditLog}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 font-semibold text-white bg-[#6B8F3A] rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Audit .xlsx
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F7F5EC] border-b border-[#DCE3D2] text-[#5B6352]">
                    <th className="py-2.5 px-4">Time (IST)</th>
                    <th className="py-2.5 px-4">Actor</th>
                    <th className="py-2.5 px-4">Action</th>
                    <th className="py-2.5 px-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3D2]/60">
                  {filteredAuditLogs.slice(0, 120).map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 px-4 font-mono-tabular whitespace-nowrap">{formatTimestampIST(log.timestamp)}</td>
                      <td className="py-2.5 px-4">{log.actorEmail}</td>
                      <td className="py-2.5 px-4 font-mono-tabular font-semibold">{log.action}</td>
                      <td className="py-2.5 px-4 text-[#5B6352]">{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
};
