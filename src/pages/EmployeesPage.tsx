import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, ChevronLeft, ChevronRight, Download, Edit2, Plus, Search, X } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { Layout } from '../components/Layout';
import { useApp } from '../context/AppContext';
import { Employee, EmployeeCategory, EmploymentStatus, EmploymentType } from '../types/hrms';
import { exportWorkbookToXlsx } from '../utils/exportUtils';
import { formatReadableDate, getTodayIST } from '../utils/istDate';

type SortKey = 'employeeId' | 'fullName' | 'joiningDate';

export const EmployeesPage: React.FC = () => {
  const {
    employees,
    workspaces,
    shifts,
    departments: deptConfigs,
    saveEmployee,
    isPcAdmin,
    isFounderAdmin,
    canExportExcel,
    companySettings,
    logExportAudit,
  } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const isElevated = isPcAdmin || isFounderAdmin;

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [wsFilter, setWsFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('employeeId');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState<Employee>({
    employeeId: '',
    fullName: '',
    email: '',
    phone: '',
    designation: '',
    department: deptConfigs[0]?.name || 'Horticulture R&D',
    employmentType: 'Full-time',
    employmentStatus: 'Active',
    employeeCategory: 'office',
    workspaceId: workspaces[0]?.id || 'ws_greenhouse',
    shiftId: shifts[0]?.id || 'shift_greenhouse',
    joiningDate: getTodayIST(),
    reportingManager: '',
    officeLocation: 'Greenhouse',
  });

  useEffect(() => {
    if (searchParams.get('add') === '1' && isElevated) {
      openAddModal();
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, isElevated]);

  const departments = useMemo(() => {
    const set = new Set(employees.map((e) => e.department).filter(Boolean));
    return Array.from(set).sort();
  }, [employees]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees
      .filter((e) => {
        if (deptFilter !== 'ALL' && e.department !== deptFilter) return false;
        if (wsFilter !== 'ALL' && e.workspaceId !== wsFilter) return false;
        if (statusFilter !== 'ALL' && e.employmentStatus !== statusFilter) return false;
        if (
          q &&
          !e.fullName.toLowerCase().includes(q) &&
          !e.employeeId.toLowerCase().includes(q) &&
          !e.email.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const cmp = a[sortKey].localeCompare(b[sortKey]);
        return sortAsc ? cmp : -cmp;
      });
  }, [employees, search, deptFilter, wsFilter, statusFilter, sortKey, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  function openAddModal() {
    const nextNum = companySettings.nextEmployeeNumber || employees.length + 1;
    const prefix = companySettings.employeeIdPrefix || 'ARL';
    setEditingEmployee(null);
    setFormError(null);
    setForm({
      employeeId: `${prefix}-${String(nextNum).padStart(3, '0')}`,
      fullName: '',
      email: '',
      phone: '',
      designation: '',
      department: deptConfigs[0]?.name || 'Horticulture R&D',
      employmentType: 'Full-time',
      employmentStatus: 'Active',
      employeeCategory: 'office',
      workspaceId: workspaces[0]?.id || 'ws_greenhouse',
      shiftId: shifts[0]?.id || 'shift_greenhouse',
      joiningDate: getTodayIST(),
      reportingManager: '',
      officeLocation: workspaces[0]?.name || 'Greenhouse',
      probationMonths: companySettings.defaultProbationMonths || 3,
      probationStatus: 'On Probation',
    });
    setModalOpen(true);
  }

  function openEditModal(emp: Employee) {
    setEditingEmployee(emp);
    setFormError(null);
    setForm({ ...emp });
    setModalOpen(true);
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortAsc((s) => !s);
    else {
      setSortKey(key);
      setSortAsc(true);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!/^[a-zA-Z0-9_-]{2,32}$/.test(form.employeeId.trim())) {
      setFormError('Employee ID must be 2–32 alphanumeric characters (hyphens or underscores allowed).');
      return;
    }
    if (!form.fullName.trim() || !form.email.trim() || !form.designation.trim() || !form.department.trim()) {
      setFormError('Full name, company email, designation, and department are required.');
      return;
    }
    if (!editingEmployee && employees.some((emp) => emp.employeeId === form.employeeId.trim())) {
      setFormError(`Employee ID ${form.employeeId.trim()} already exists.`);
      return;
    }

    const wsName = workspaces.find((w) => w.id === form.workspaceId)?.name || form.officeLocation;

    setSaving(true);
    try {
      await saveEmployee(
        {
          ...form,
          employeeId: form.employeeId.trim(),
          fullName: form.fullName.trim(),
          email: form.email.trim().toLowerCase(),
          designation: form.designation.trim(),
          department: form.department.trim(),
          officeLocation: wsName,
        },
        !editingEmployee
      );
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save employee.');
    } finally {
      setSaving(false);
    }
  }

  function handleExportDirectory() {
    if (!canExportExcel) return;
    exportWorkbookToXlsx({
      filename: `ARL_Employee_Directory_${getTodayIST()}.xlsx`,
      title: 'AgResearch Labs Employee Directory',
      sheets: [
        {
          sheetName: 'Directory',
          headers: ['Employee ID', 'Name', 'Designation', 'Department', 'Workspace', 'Shift', 'Category', 'Reports To', 'Email', 'Status', 'Joining Date'],
          rows: filtered.map((e) => [
            e.employeeId,
            e.fullName,
            e.designation,
            e.department,
            workspaces.find((w) => w.id === e.workspaceId)?.name || e.workspaceId,
            shifts.find((s) => s.id === e.shiftId)?.name || e.shiftId,
            e.employeeCategory,
            e.reportingManager || '—',
            e.email,
            e.employmentStatus,
            e.joiningDate,
          ]),
        },
      ],
      onExportAudit: logExportAudit,
    });
  }

  return (
    <Layout title="Directory" breadcrumbs={[{ label: 'AgResearch Labs People' }]}>
      <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 sm:p-5 border-b border-[#DCE3D2] dark:border-[#30382B] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-[#5B6352] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by name, ID, or email..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#F7F5EC] dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg"
              />
            </div>

            <select
              value={wsFilter}
              onChange={(e) => {
                setWsFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs bg-white dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg"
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
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs bg-white dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg"
            >
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs bg-white dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg"
            >
              <option value="ALL">All Statuses</option>
              <option value="Active">Active</option>
              <option value="On Notice">On Notice</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canExportExcel && (
              <button
                type="button"
                onClick={handleExportDirectory}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1E241B] bg-[#E9EFDC] hover:bg-[#DCE3D2] rounded-lg transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#6B8F3A]" />
                Export .xlsx
              </button>
            )}
            {isElevated && (
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Employee
              </button>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F7F5EC]/70 dark:bg-[#26301B]/60 border-b border-[#DCE3D2] dark:border-[#30382B] text-[11px] font-semibold text-[#5B6352] dark:text-[#A8B29D] uppercase tracking-wider">
                <th className="py-3 px-4">
                  <button type="button" onClick={() => toggleSort('fullName')} className="inline-flex items-center gap-1">
                    Employee
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4">
                  <button type="button" onClick={() => toggleSort('employeeId')} className="inline-flex items-center gap-1">
                    ID
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4">Designation</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4">Workspace & Shift</th>
                <th className="py-3 px-4">Reports To</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">
                  <button type="button" onClick={() => toggleSort('joiningDate')} className="inline-flex items-center gap-1">
                    Joined
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                {isElevated && <th className="py-3 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE3D2]/60 dark:divide-[#30382B] text-xs">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={isElevated ? 9 : 8} className="py-12 text-center text-[#5B6352]">
                    No employees match the selected filters.
                  </td>
                </tr>
              ) : (
                paginated.map((emp) => {
                  const statusTone =
                    emp.employmentStatus === 'Active'
                      ? 'bg-[#D8F3DC] text-[#1E4D33] border-[#74C69D]'
                      : emp.employmentStatus === 'On Notice'
                      ? 'bg-[#FFF3B0] text-[#7A4A10] border-[#F4A261]'
                      : 'bg-[#F7F5EC] text-[#5B6352] border-[#DCE3D2]';
                  const wsName = workspaces.find((w) => w.id === emp.workspaceId)?.name || emp.workspaceId;
                  const shiftName = shifts.find((s) => s.id === emp.shiftId)?.name || emp.shiftId;
                  return (
                    <tr
                      key={emp.employeeId}
                      onClick={() => navigate(`/employees/${emp.employeeId}`)}
                      className="hover:bg-[#F7F5EC]/60 dark:hover:bg-[#26301B]/30 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <Avatar src={emp.avatarUrl} name={emp.fullName} size="sm" />
                          <div>
                            <span className="font-semibold block whitespace-nowrap">{emp.fullName}</span>
                            <span className="text-[11px] text-[#5B6352] dark:text-[#A8B29D]">{emp.email}</span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">{emp.employeeId}</td>
                      <td className="py-3 px-4 whitespace-nowrap">{emp.designation}</td>
                      <td className="py-3 px-4 whitespace-nowrap">{emp.department}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-medium block">{wsName}</span>
                        <span className="text-[10px] text-[#5B6352]">{shiftName}</span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">{emp.reportingManager || '—'}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-medium ${statusTone}`}>
                          {emp.employmentStatus}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">{formatReadableDate(emp.joiningDate)}</td>
                      {isElevated && (
                        <td className="py-3 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => openEditModal(emp)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#5B6352] hover:text-[#1E241B] hover:bg-[#E9EFDC] rounded-md"
                          >
                            <Edit2 className="w-3 h-3" />
                            Edit
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-[#DCE3D2] dark:border-[#30382B] flex items-center justify-between text-xs text-[#5B6352]">
          <span className="tabular-nums">
            Showing {filtered.length === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(page * pageSize, filtered.length)} of{' '}
            {filtered.length}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="p-1.5 rounded-md border border-[#DCE3D2] disabled:opacity-40 hover:bg-[#F7F5EC]"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 tabular-nums">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="p-1.5 rounded-md border border-[#DCE3D2] disabled:opacity-40 hover:bg-[#F7F5EC]"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Add / Edit Employee Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/45 p-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl shadow-xl max-w-xl w-full max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-[#DCE3D2] flex items-center justify-between">
              <h2 className="font-display text-base font-bold">
                {editingEmployee ? `Edit ${editingEmployee.fullName}` : 'Add New Employee'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-4 h-4 text-[#5B6352]" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
              {formError && <div className="p-3 rounded-lg bg-[#FDF2F2] border border-[#F5C6C4] text-[#A3251E]">{formError}</div>}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium mb-1">Employee ID *</label>
                  <input
                    type="text"
                    disabled={Boolean(editingEmployee)}
                    value={form.employeeId}
                    onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular disabled:opacity-60"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Full Name *</label>
                  <input
                    type="text"
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Company Email *</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={form.phone || ''}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Designation *</label>
                  <input
                    type="text"
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Department *</label>
                  <input
                    type="text"
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Workspace *</label>
                  <select
                    value={form.workspaceId}
                    onChange={(e) => setForm({ ...form, workspaceId: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                  >
                    {workspaces.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.type})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Shift *</label>
                  <select
                    value={form.shiftId}
                    onChange={(e) => setForm({ ...form, shiftId: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                  >
                    {shifts.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.startTime}–{s.endTime})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Employment Type</label>
                  <select
                    value={form.employmentType}
                    onChange={(e) => setForm({ ...form, employmentType: e.target.value as EmploymentType })}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                  >
                    <option value="Full-time">Full-time</option>
                    <option value="Part-time">Part-time</option>
                    <option value="Contract">Contract</option>
                    <option value="Intern">Intern</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Employee Category</label>
                  <select
                    value={form.employeeCategory}
                    onChange={(e) => setForm({ ...form, employeeCategory: e.target.value as EmployeeCategory })}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                  >
                    <option value="office">office</option>
                    <option value="blue-collar">blue-collar</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Employment Status</label>
                  <select
                    value={form.employmentStatus}
                    onChange={(e) => setForm({ ...form, employmentStatus: e.target.value as EmploymentStatus })}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                  >
                    <option value="Active">Active</option>
                    <option value="On Notice">On Notice</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Joining Date (IST) *</label>
                  <input
                    type="date"
                    value={form.joiningDate}
                    onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular"
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium mb-1">Reporting Manager</label>
                  <select
                    value={form.reportingManagerId || ''}
                    onChange={(e) => {
                      const mgrId = e.target.value || undefined;
                      const mgr = employees.find((emp) => emp.employeeId === mgrId);
                      setForm({
                        ...form,
                        reportingManagerId: mgr?.employeeId,
                        reportingManager: mgr?.fullName,
                        managerUid: mgr?.uid,
                      });
                    }}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                  >
                    <option value="">None (Founder / Top Level)</option>
                    {employees
                      .filter((emp) => emp.employeeId !== form.employeeId)
                      .map((emp) => (
                        <option key={emp.employeeId} value={emp.employeeId}>
                          {emp.fullName} ({emp.designation} · {emp.employeeId})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="pt-4 border-t border-[#DCE3D2] flex items-center justify-end gap-2.5">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 border border-[#DCE3D2] rounded-lg">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingEmployee ? 'Save Changes' : 'Create Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
};
