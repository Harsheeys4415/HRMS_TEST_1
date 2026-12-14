import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Edit3,
  GitFork,
  Plus,
  Search,
  ShieldCheck,
  Sprout,
  Users,
  X,
} from 'lucide-react';
import { Avatar } from '../components/Avatar';
import { Layout } from '../components/Layout';
import { useApp } from '../context/AppContext';
import { DepartmentConfig, Employee } from '../types/hrms';
import { formatReadableDate } from '../utils/istDate';

const FOUNDER_COLORS: Record<string, { border: string; bg: string; tag: string }> = {
  EMP001: { border: '#2e7d4f', bg: '#E9F3EC', tag: 'Arun Sharma' },
  EMP002: { border: '#1d6a8c', bg: '#E7F2F7', tag: 'Arvind Gupta' },
  EMP003: { border: '#b5532f', bg: '#F9ECE7', tag: 'Pradeep Rao' },
};

export const RootsPage: React.FC = () => {
  const {
    employees,
    departments,
    workspaces,
    careerMilestones,
    currentEmployee,
    isPcAdmin,
    isFounderAdmin,
    moveEmployeeHierarchy,
    saveDepartment,
  } = useApp();

  const isElevated = isPcAdmin || isFounderAdmin;

  const [layoutMode, setLayoutMode] = useState<'horizontal' | 'vertical'>('horizontal');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set(['EMP001', 'EMP002', 'EMP003', 'EMP028']));

  // Career Journey Drawer
  const [selectedEmp, setSelectedEmp] = useState<Employee | null>(null);

  // Move Employee Modal (strict un-defaulted radio choice when employee has reports)
  const [moveModalEmp, setMoveModalEmp] = useState<Employee | null>(null);
  const [moveNewMgrId, setMoveNewMgrId] = useState('');
  const [moveNewDept, setMoveNewDept] = useState('');
  const [moveMode, setMoveMode] = useState<'WITH_TEAM' | 'ALONE' | ''>('');
  const [moveReplacementMgrId, setMoveReplacementMgrId] = useState('');
  const [moveError, setMoveError] = useState<string | null>(null);

  // Department Modal
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [deptForm, setDeptForm] = useState<DepartmentConfig>({
    id: '',
    name: '',
    emoji: '🌱',
    founderId: 'EMP001',
    headEmployeeId: '',
    orderIndex: departments.length + 1,
  });

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.employmentStatus !== 'Inactive'),
    [employees]
  );

  const founders = useMemo(
    () => activeEmployees.filter((e) => !e.reportingManagerId && !e.isEa),
    [activeEmployees]
  );

  const eaPerson = useMemo(
    () => activeEmployees.find((e) => e.isEa),
    [activeEmployees]
  );

  const childrenByManager = useMemo(() => {
    const map = new Map<string, Employee[]>();
    for (const emp of activeEmployees) {
      if (!emp.reportingManagerId) continue;
      const list = map.get(emp.reportingManagerId) || [];
      list.push(emp);
      map.set(emp.reportingManagerId, list);
    }
    return map;
  }, [activeEmployees]);

  // Expand branches automatically when search matches
  const matchedIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return new Set<string>();
    const set = new Set<string>();
    for (const e of activeEmployees) {
      if (
        e.fullName.toLowerCase().includes(q) ||
        e.designation.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q)
      ) {
        set.add(e.employeeId);
      }
    }
    return set;
  }, [activeEmployees, searchQuery]);

  const effectiveExpanded = useMemo(() => {
    if (matchedIds.size === 0) return expandedIds;
    const next = new Set(expandedIds);
    for (const id of matchedIds) {
      let cur = activeEmployees.find((e) => e.employeeId === id)?.reportingManagerId;
      const seen = new Set<string>();
      while (cur && !seen.has(cur)) {
        next.add(cur);
        seen.add(cur);
        cur = activeEmployees.find((e) => e.employeeId === cur)?.reportingManagerId;
      }
    }
    return next;
  }, [expandedIds, matchedIds, activeEmployees]);

  const toggleExpand = (empId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(empId)) next.delete(empId);
      else next.add(empId);
      return next;
    });
  };

  const expandAll = () => setExpandedIds(new Set(activeEmployees.map((e) => e.employeeId)));
  const collapseAll = () => setExpandedIds(new Set());

  const isAncestorManager = (target: Employee): boolean => {
    if (!currentEmployee) return false;
    let cur = target.reportingManagerId;
    const visited = new Set<string>();
    while (cur && !visited.has(cur)) {
      if (cur === currentEmployee.employeeId) return true;
      visited.add(cur);
      cur = activeEmployees.find((e) => e.employeeId === cur)?.reportingManagerId;
    }
    return false;
  };

  const canSeeJourney = (target: Employee): boolean =>
    Boolean(isElevated || (currentEmployee && target.employeeId === currentEmployee.employeeId) || isAncestorManager(target));

  const openMoveModal = (emp: Employee) => {
    const reports = childrenByManager.get(emp.employeeId) || [];
    setMoveModalEmp(emp);
    setMoveNewMgrId(emp.reportingManagerId || 'EMP001');
    setMoveNewDept(emp.department);
    setMoveMode(reports.length === 0 ? 'ALONE' : ''); // STRICT un-defaulted when employee has direct reports
    setMoveReplacementMgrId('');
    setMoveError(null);
  };

  const handleConfirmMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveModalEmp) return;
    const reports = childrenByManager.get(moveModalEmp.employeeId) || [];
    if (reports.length > 0 && !moveMode) {
      setMoveError('Please explicitly choose whether to move this manager with their team or move alone.');
      return;
    }
    if (reports.length > 0 && moveMode === 'ALONE' && !moveReplacementMgrId) {
      setMoveError('Please select the replacement manager for their direct reports.');
      return;
    }
    await moveEmployeeHierarchy({
      employeeId: moveModalEmp.employeeId,
      newManagerId: moveNewMgrId || undefined,
      newDepartment: moveNewDept || moveModalEmp.department,
      mode: moveMode === 'WITH_TEAM' ? 'WITH_TEAM' : 'ALONE',
      replacementManagerIdForReports: moveMode === 'ALONE' ? moveReplacementMgrId : undefined,
    });
    setMoveModalEmp(null);
  };

  const renderPersonCard = (emp: Employee, founderColorId?: string) => {
    const reports = childrenByManager.get(emp.employeeId) || [];
    const isExpanded = effectiveExpanded.has(emp.employeeId);
    const isMatch = matchedIds.has(emp.employeeId);
    const wsName = workspaces.find((w) => w.id === emp.workspaceId)?.name || 'Greenhouse';
    const fStyle = founderColorId ? FOUNDER_COLORS[founderColorId] : undefined;

    return (
      <div
        key={emp.employeeId}
        className={`relative rounded-xl border p-3 bg-white dark:bg-[#20251C] transition-all min-w-[230px] max-w-[270px] ${
          isMatch ? 'ring-2 ring-[#6B8F3A] border-[#6B8F3A]' : 'border-[#DCE3D2] dark:border-[#30382B]'
        }`}
        style={fStyle ? { borderTopWidth: '3px', borderTopColor: fStyle.border } : undefined}
      >
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => setSelectedEmp(emp)}
            className="flex items-center gap-2.5 text-left min-w-0 flex-1"
          >
            <Avatar src={emp.avatarUrl} name={emp.fullName} size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-bold truncate">{emp.fullName}</p>
                {emp.groupName && (
                  <span className="px-1.5 py-0.2 rounded bg-[#E9EFDC] text-[#1E4D33] text-[9px] font-semibold">
                    {emp.groupName}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#5B6352] dark:text-[#A8B29D] truncate">{emp.designation}</p>
              <p className="text-[10px] text-[#5B6352] truncate mt-0.5">
                {emp.department} · {wsName}
              </p>
            </div>
          </button>

          {reports.length > 0 && (
            <button
              type="button"
              onClick={() => toggleExpand(emp.employeeId)}
              className="p-1 rounded-md hover:bg-[#F7F5EC] dark:hover:bg-[#26301B] text-[#5B6352]"
              title={isExpanded ? 'Collapse branch' : 'Expand branch'}
            >
              {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        {/* Dotted dual-reporting badge (e.g. Jhalak -> Arvind) */}
        {emp.dottedManagerId && (
          <div className="mt-2 px-2 py-1 rounded bg-[#E7F2F7] border border-dashed border-[#1d6a8c] text-[10px] text-[#1d6a8c] font-medium flex items-center gap-1">
            <span>Dotted line → {activeEmployees.find((m) => m.employeeId === emp.dottedManagerId)?.fullName}</span>
          </div>
        )}

        {/* Farm crew 40+ placeholder under Ashwin */}
        {emp.hasCrewPlaceholder && (
          <div className="mt-2 px-2 py-1 rounded bg-[#E9EFDC] border border-[#DCE3D2] text-[10px] text-[#1E4D33] font-semibold flex items-center gap-1.5">
            <Sprout className="w-3 h-3" />
            <span>Farm crew · 40+ (Roster ready)</span>
          </div>
        )}

        {reports.length > 0 && (
          <div className="mt-2 pt-1.5 border-t border-[#DCE3D2]/60 flex items-center justify-between text-[10px] text-[#5B6352]">
            <span>{reports.length} direct report{reports.length > 1 ? 's' : ''}</span>
            {isElevated && emp.reportingManagerId && (
              <button
                type="button"
                onClick={() => openMoveModal(emp)}
                className="font-semibold text-[#6B8F3A] hover:underline"
              >
                Move
              </button>
            )}
          </div>
        )}
        {reports.length === 0 && isElevated && emp.reportingManagerId && (
          <div className="mt-2 pt-1.5 border-t border-[#DCE3D2]/60 flex justify-end text-[10px]">
            <button
              type="button"
              onClick={() => openMoveModal(emp)}
              className="font-semibold text-[#6B8F3A] hover:underline"
            >
              Move
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderBranch = (emp: Employee, founderColorId?: string): React.ReactNode => {
    const reports = childrenByManager.get(emp.employeeId) || [];
    const isExpanded = effectiveExpanded.has(emp.employeeId);

    return (
      <div
        key={emp.employeeId}
        className={`flex ${
          layoutMode === 'vertical' ? 'flex-col items-start gap-3' : 'flex-col items-center gap-4'
        }`}
      >
        {renderPersonCard(emp, founderColorId)}

        {reports.length > 0 && isExpanded && (
          <div
            className={`${
              layoutMode === 'vertical'
                ? 'pl-6 border-l-2 border-[#DCE3D2] space-y-3'
                : 'pt-3 border-t-2 border-[#DCE3D2] flex flex-wrap justify-center gap-4'
            }`}
          >
            {reports.map((child) => renderBranch(child, founderColorId))}
          </div>
        )}
      </div>
    );
  };

  return (
    <Layout title="The Roots" breadcrumbs={[{ label: 'AgResearch Labs Org Tree & Career Journeys' }]}>
      <div className="space-y-5">
        {/* Controls Toolbar */}
        <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative min-w-[220px] flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-[#5B6352] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Find person, role, or department..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-xs bg-[#F7F5EC] dark:bg-[#26301B] border border-[#DCE3D2] rounded-lg"
              />
            </div>

            <button
              type="button"
              onClick={() => setLayoutMode((m) => (m === 'horizontal' ? 'vertical' : 'horizontal'))}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#F7F5EC] dark:bg-[#26301B] border border-[#DCE3D2] rounded-lg"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-[#6B8F3A]" />
              {layoutMode === 'horizontal' ? 'Horizontal Tree' : 'Vertical Tree'}
            </button>

            <button
              type="button"
              onClick={expandAll}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border border-[#DCE3D2] rounded-lg hover:bg-[#F7F5EC]"
            >
              <ChevronsUpDown className="w-3.5 h-3.5" />
              Expand All
            </button>
            <button
              type="button"
              onClick={collapseAll}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border border-[#DCE3D2] rounded-lg hover:bg-[#F7F5EC]"
            >
              <ChevronsDownUp className="w-3.5 h-3.5" />
              Collapse
            </button>
          </div>

          {isElevated && (
            <button
              type="button"
              onClick={() => {
                setDeptForm({
                  id: `dept_${Date.now().toString().slice(-4)}`,
                  name: '',
                  emoji: '🌱',
                  founderId: 'EMP001',
                  headEmployeeId: '',
                  orderIndex: departments.length + 1,
                });
                setDeptModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Department
            </button>
          )}
        </div>

        {/* Founders + EA Top Band */}
        <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-5 overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 mb-5 border-b border-[#DCE3D2]">
            <div className="flex items-center gap-2 text-xs text-[#5B6352]">
              <GitFork className="w-4 h-4 text-[#6B8F3A]" />
              <span>Click any card to open Career Journey · Dashed connector marks dual reporting (Jhalak → Arvind)</span>
            </div>
            {eaPerson && (
              <button
                type="button"
                onClick={() => setSelectedEmp(eaPerson)}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#F7F5EC] dark:bg-[#26301B] border border-[#DCE3D2] text-xs hover:border-[#6B8F3A]"
              >
                <Avatar src={eaPerson.avatarUrl} name={eaPerson.fullName} size="xs" />
                <div className="text-left">
                  <span className="font-bold block">{eaPerson.fullName}</span>
                  <span className="text-[10px] text-[#5B6352]">Executive Assistant to Founders</span>
                </div>
              </button>
            )}
          </div>

          {/* 3 Founder Pillars */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
            {founders.map((founder) => (
              <div
                key={founder.employeeId}
                className="p-4 rounded-2xl bg-[#F7F5EC]/60 dark:bg-[#171A14]/60 border border-[#DCE3D2] dark:border-[#30382B] flex flex-col items-center"
              >
                {renderBranch(founder, founder.employeeId)}
              </div>
            ))}
          </div>

          {/* Departments Strip (Editable order/heads for P&C) */}
          <div className="mt-6 pt-5 border-t border-[#DCE3D2]">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#5B6352] mb-3">
              AgResearch Labs Departments ({departments.length})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {departments.map((d) => {
                const head = activeEmployees.find((e) => e.employeeId === d.headEmployeeId);
                const founder = activeEmployees.find((e) => e.employeeId === d.founderId);
                const dualFounder = d.dualFounderId
                  ? activeEmployees.find((e) => e.employeeId === d.dualFounderId)
                  : undefined;
                return (
                  <div
                    key={d.id}
                    className="p-3 rounded-xl bg-[#F7F5EC] dark:bg-[#26301B]/60 border border-[#DCE3D2] flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="font-bold">
                        {d.emoji} {d.name}
                      </p>
                      <p className="text-[11px] text-[#5B6352] mt-0.5">
                        Founder: {founder?.fullName.split(' ')[0]}
                        {dualFounder ? ` & ${dualFounder.fullName.split(' ')[0]}` : ''}
                        {head ? ` · Lead: ${head.fullName}` : ''}
                      </p>
                    </div>
                    {isElevated && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeptForm(d);
                          setDeptModalOpen(true);
                        }}
                        className="p-1.5 rounded-lg hover:bg-white text-[#5B6352]"
                        title="Edit Department"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Career Journey Side Drawer */}
      {selectedEmp && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#1E241B]/40">
          <div className="bg-white dark:bg-[#20251C] w-full max-w-md h-full shadow-2xl border-l border-[#DCE3D2] p-6 overflow-y-auto flex flex-col justify-between">
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#DCE3D2]">
                <div className="flex items-center gap-3">
                  <Avatar src={selectedEmp.avatarUrl} name={selectedEmp.fullName} size="lg" />
                  <div>
                    <h3 className="font-display text-base font-extrabold">{selectedEmp.fullName}</h3>
                    <p className="text-xs text-[#5B6352]">
                      {selectedEmp.designation} · {selectedEmp.employeeId}
                    </p>
                  </div>
                </div>
                <button type="button" onClick={() => setSelectedEmp(null)}>
                  <X className="w-4 h-4 text-[#5B6352]" />
                </button>
              </div>

              {/* Public Core Info */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#F7F5EC] dark:bg-[#26301B]">
                  <p className="text-[#5B6352] text-[10px]">Department</p>
                  <p className="font-semibold mt-0.5">{selectedEmp.department}</p>
                </div>
                <div className="p-3 rounded-xl bg-[#F7F5EC] dark:bg-[#26301B]">
                  <p className="text-[#5B6352] text-[10px]">Workspace</p>
                  <p className="font-semibold mt-0.5">
                    {workspaces.find((w) => w.id === selectedEmp.workspaceId)?.name || 'Greenhouse'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#F7F5EC] dark:bg-[#26301B] col-span-2">
                  <p className="text-[#5B6352] text-[10px]">Reporting Line</p>
                  <p className="font-semibold mt-0.5">
                    {selectedEmp.reportingManager || 'Co-Founder'}
                    {selectedEmp.dottedManagerId &&
                      ` · Dotted to ${activeEmployees.find((e) => e.employeeId === selectedEmp.dottedManagerId)?.fullName}`}
                  </p>
                </div>
              </div>

              {/* Private Status & Career Milestones */}
              {canSeeJourney(selectedEmp) ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold">Career Journey Timeline</span>
                    <span className="px-2 py-0.5 rounded bg-[#E9EFDC] text-[#1E4D33] font-semibold">
                      {selectedEmp.employmentStatus} · {selectedEmp.probationStatus || 'Confirmed'}
                    </span>
                  </div>
                  <div className="space-y-2.5 text-xs">
                    <div className="p-3 rounded-xl border border-[#DCE3D2]">
                      <div className="flex justify-between font-semibold">
                        <span>Joined AgResearch Labs</span>
                        <span className="font-mono-tabular text-[#5B6352]">{formatReadableDate(selectedEmp.joiningDate)}</span>
                      </div>
                      <p className="text-[#5B6352] mt-0.5">
                        {selectedEmp.designation} in {selectedEmp.department}
                      </p>
                    </div>
                    {careerMilestones
                      .filter((m) => m.employeeId === selectedEmp.employeeId)
                      .map((m) => (
                        <div key={m.id} className="p-3 rounded-xl border border-[#DCE3D2] bg-[#F7F5EC]/60">
                          <div className="flex justify-between font-semibold">
                            <span>{m.title}</span>
                            <span className="font-mono-tabular text-[#5B6352]">{formatReadableDate(m.date)}</span>
                          </div>
                          <p className="text-[#5B6352] mt-0.5">{m.detail}</p>
                        </div>
                      ))}
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-[#F7F5EC] border border-[#DCE3D2] text-xs text-[#5B6352] flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#6B8F3A] shrink-0" />
                  <span>Career milestones and probation history are visible only to self, management chain, and P&C.</span>
                </div>
              )}
            </div>

            {isElevated && selectedEmp.reportingManagerId && (
              <div className="pt-4 border-t border-[#DCE3D2] flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    const emp = selectedEmp;
                    setSelectedEmp(null);
                    openMoveModal(emp);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#6B8F3A] rounded-lg"
                >
                  <Users className="w-3.5 h-3.5" />
                  Move Employee in Org Tree
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Move Employee Modal */}
      {moveModalEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/45 p-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl shadow-xl max-w-md w-full p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3D2]">
              <h3 className="font-display text-sm font-bold">Move {moveModalEmp.fullName}</h3>
              <button type="button" onClick={() => setMoveModalEmp(null)}>
                <X className="w-4 h-4 text-[#5B6352]" />
              </button>
            </div>
            <form onSubmit={handleConfirmMove} className="mt-4 space-y-3.5 text-xs">
              {moveError && <div className="p-2.5 rounded-lg bg-[#FDF2F2] border border-[#F5C6C4] text-[#A3251E]">{moveError}</div>}

              <div>
                <label className="block font-medium mb-1">New Reporting Manager *</label>
                <select
                  value={moveNewMgrId}
                  onChange={(e) => setMoveNewMgrId(e.target.value)}
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                >
                  {activeEmployees
                    .filter((e) => e.employeeId !== moveModalEmp.employeeId)
                    .map((e) => (
                      <option key={e.employeeId} value={e.employeeId}>
                        {e.fullName} ({e.designation})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block font-medium mb-1">Department</label>
                <select
                  value={moveNewDept}
                  onChange={(e) => setMoveNewDept(e.target.value)}
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              {(childrenByManager.get(moveModalEmp.employeeId) || []).length > 0 && (
                <div className="p-3.5 rounded-xl bg-[#FFF9E6] border border-[#E6D5A7] space-y-2.5">
                  <p className="font-bold text-[#6B420D]">
                    {moveModalEmp.fullName} has {(childrenByManager.get(moveModalEmp.employeeId) || []).length} direct report(s). Choose how to move:
                  </p>
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="move_mode"
                      checked={moveMode === 'WITH_TEAM'}
                      onChange={() => setMoveMode('WITH_TEAM')}
                    />
                    <span>Move with their team (direct reports stay under {moveModalEmp.fullName.split(' ')[0]})</span>
                  </label>
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="move_mode"
                      checked={moveMode === 'ALONE'}
                      onChange={() => setMoveMode('ALONE')}
                    />
                    <span>Move alone & assign replacement manager for direct reports</span>
                  </label>

                  {moveMode === 'ALONE' && (
                    <div className="pt-1">
                      <label className="block font-medium mb-1">Replacement Manager for Reports *</label>
                      <select
                        required
                        value={moveReplacementMgrId}
                        onChange={(e) => setMoveReplacementMgrId(e.target.value)}
                        className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white"
                      >
                        <option value="">Select replacement manager...</option>
                        {activeEmployees
                          .filter((e) => e.employeeId !== moveModalEmp.employeeId)
                          .map((e) => (
                            <option key={e.employeeId} value={e.employeeId}>
                              {e.fullName} ({e.designation})
                            </option>
                          ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setMoveModalEmp(null)} className="px-4 py-2 border border-[#DCE3D2] rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#6B8F3A] rounded-lg">
                  Confirm Move
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add/Edit Department Modal */}
      {deptModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/45 p-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl shadow-xl max-w-md w-full p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3D2]">
              <h3 className="font-display text-sm font-bold">Department Configuration</h3>
              <button type="button" onClick={() => setDeptModalOpen(false)}>
                <X className="w-4 h-4 text-[#5B6352]" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await saveDepartment(deptForm);
                setDeptModalOpen(false);
              }}
              className="mt-4 space-y-3 text-xs"
            >
              <div className="grid grid-cols-4 gap-3">
                <div>
                  <label className="block font-medium mb-1">Emoji</label>
                  <input
                    type="text"
                    value={deptForm.emoji}
                    onChange={(e) => setDeptForm({ ...deptForm, emoji: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg text-center"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block font-medium mb-1">Department Name *</label>
                  <input
                    type="text"
                    required
                    value={deptForm.name}
                    onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Founder Branch</label>
                  <select
                    value={deptForm.founderId}
                    onChange={(e) => setDeptForm({ ...deptForm, founderId: e.target.value })}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white"
                  >
                    {founders.map((f) => (
                      <option key={f.employeeId} value={f.employeeId}>
                        {f.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Display Order</label>
                  <input
                    type="number"
                    value={deptForm.orderIndex}
                    onChange={(e) => setDeptForm({ ...deptForm, orderIndex: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Department Lead</label>
                <select
                  value={deptForm.headEmployeeId}
                  onChange={(e) => setDeptForm({ ...deptForm, headEmployeeId: e.target.value })}
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white"
                >
                  <option value="">Select Lead</option>
                  {activeEmployees.map((e) => (
                    <option key={e.employeeId} value={e.employeeId}>
                      {e.fullName} ({e.designation})
                    </option>
                  ))}
                </select>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setDeptModalOpen(false)} className="px-4 py-2 border border-[#DCE3D2] rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#6B8F3A] rounded-lg">
                  Save Department
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
};
