import React, { useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Download,
  Image as ImageIcon,
  LayoutGrid,
  Pin,
  Printer,
  Share2,
  ShieldAlert,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Layout } from '../components/Layout';
import { useApp } from '../context/AppContext';
import { PulseChartType, PulseGroupBy, PulseMetricKey, PulsePin, PulseShare } from '../types/hrms';
import { computeEmployeeDiscrepancy } from '../utils/discrepancyEngine';
import { exportSvgElementToPng, exportWorkbookToXlsx } from '../utils/exportUtils';
import { diffCalendarDaysIST } from '../utils/istDate';

const CHART_COLORS = ['#6B8F3A', '#1d6a8c', '#b5532f', '#F4A261', '#74C69D', '#5B6352', '#E76F51'];

const METRIC_LABELS: Record<PulseMetricKey, string> = {
  headcount: 'Headcount',
  new_joiners: 'New Joiners',
  attrition_rate: 'Attrition Rate (%)',
  offer_to_join: 'Offer-to-Join Rate (%)',
  avg_ctc: 'Avg Annual CTC (INR)',
  wfo_compliance: 'Hybrid WFO Compliance (%)',
  leave_utilisation: 'Approved Leave Days Used',
};

const GROUP_BY_LABELS: Record<PulseGroupBy, string> = {
  department: 'Department',
  designation: 'Designation',
  reportingManager: 'Reporting Manager',
  month: 'Joining Month',
  gender: 'Gender',
  workspace: 'Workspace',
  tenure: 'Tenure Bucket',
  status: 'Employment Status',
};

type PulseTab = 'dashboard' | 'chart_builder' | 'table_builder' | 'shares';

export const PulseAnalyticsPage: React.FC = () => {
  const {
    currentEmployee,
    isPcAdmin,
    isFounderAdmin,
    isLeadershipViewer,
    canExportExcel,
    employees,
    workspaces,
    shifts,
    offers,
    exits,
    attendance,
    workLocationRecords,
    leaveApplications,
    extraWfhRequests,
    regularisationRequests,
    companySchedule,
    employeeOverrides,
    holidays,
    companySettings,
    pulsePins,
    pulseShares,
    getAuthoritativeIST,
    savePulsePin,
    deletePulsePin,
    savePulseShare,
    logExportAudit,
  } = useApp();

  const isElevated = isPcAdmin || isFounderAdmin;
  const readOnlyViewer = isLeadershipViewer && !isElevated;
  const todayIST = getAuthoritativeIST().dateStr;
  const currentMonth = todayIST.slice(0, 7);

  const [activeTab, setActiveTab] = useState<PulseTab>('dashboard');
  const [chartType, setChartType] = useState<PulseChartType>('bar');
  const [metric, setMetric] = useState<PulseMetricKey>('headcount');
  const [groupBy, setGroupBy] = useState<PulseGroupBy>('department');
  const [wsFilter, setWsFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [pinTitle, setPinTitle] = useState('Headcount by Department');
  const chartContainerRef = useRef<HTMLDivElement | null>(null);

  // Table Builder columns
  const [selectedCols, setSelectedCols] = useState<string[]>([
    'employeeId',
    'fullName',
    'department',
    'designation',
    'workspace',
    'reportingManager',
    'employmentStatus',
    'wfoRate',
  ]);

  // Share Drawer State
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareTitle, setShareTitle] = useState('Executive Workforce Snapshot');
  const [shareMode, setShareMode] = useState<'Live' | 'Snapshot'>('Live');
  const [shareIncludeCtc, setShareIncludeCtc] = useState(false);
  const [shareExpiry, setShareExpiry] = useState('');

  const scopedEmployees = useMemo(() => {
    return employees.filter((e) => {
      if (wsFilter !== 'ALL' && e.workspaceId !== wsFilter) return false;
      if (deptFilter !== 'ALL' && e.department !== deptFilter) return false;
      return true;
    });
  }, [employees, wsFilter, deptFilter]);

  const computeChartSeries = (m: PulseMetricKey, gb: PulseGroupBy, wsIdFilter = wsFilter) => {
    const list = employees.filter((e) => (wsIdFilter !== 'ALL' ? e.workspaceId === wsIdFilter : true));
    const buckets = new Map<string, typeof list>();

    for (const emp of list) {
      let key = 'Unspecified';
      if (gb === 'department') key = emp.department || 'Other';
      else if (gb === 'designation') key = emp.designation || 'Other';
      else if (gb === 'reportingManager') key = emp.reportingManager || 'Founders';
      else if (gb === 'month') key = emp.joiningDate.slice(0, 7);
      else if (gb === 'gender') key = emp.personalInfo?.gender || 'Not specified';
      else if (gb === 'workspace') key = workspaces.find((w) => w.id === emp.workspaceId)?.name || 'Greenhouse';
      else if (gb === 'status') key = emp.employmentStatus;
      else if (gb === 'tenure') {
        const days = diffCalendarDaysIST(emp.joiningDate, todayIST);
        key = days < 180 ? '< 6 months' : days < 365 ? '6–12 months' : days < 730 ? '1–2 years' : '2+ years';
      }
      const arr = buckets.get(key) || [];
      arr.push(emp);
      buckets.set(key, arr);
    }

    const rows: Array<{ name: string; value: number }> = [];
    for (const [groupName, groupEmps] of buckets.entries()) {
      let val = 0;
      if (m === 'headcount') {
        val = groupEmps.filter((e) => e.employmentStatus !== 'Inactive').length;
      } else if (m === 'new_joiners') {
        val = groupEmps.filter((e) => e.joiningDate.startsWith(todayIST.slice(0, 4))).length;
      } else if (m === 'attrition_rate') {
        const exitedCount = exits.filter(
          (x) => x.status === 'Exited' && groupEmps.some((e) => e.employeeId === x.employeeId)
        ).length;
        val = groupEmps.length > 0 ? Math.round((exitedCount / groupEmps.length) * 100) : 0;
      } else if (m === 'offer_to_join') {
        const groupOffers = offers.filter((o) =>
          gb === 'department' ? o.department === groupName : gb === 'workspace' ? workspaces.find((w) => w.id === o.workspaceId)?.name === groupName : true
        );
        const joined = groupOffers.filter((o) => o.stage !== 'DID_NOT_JOIN' && o.offerStatus === 'Accepted').length;
        val = groupOffers.length > 0 ? Math.round((joined / groupOffers.length) * 100) : 100;
      } else if (m === 'avg_ctc') {
        const withCtc = groupEmps.filter((e) => e.ctcSummary?.annualCtcInr);
        const sum = withCtc.reduce((acc, e) => acc + (e.ctcSummary?.annualCtcInr || 0), 0);
        val = withCtc.length > 0 ? Math.round(sum / withCtc.length) : 0;
      } else if (m === 'wfo_compliance') {
        const hybridGroup = groupEmps.filter((e) => workspaces.find((w) => w.id === e.workspaceId)?.type === 'Hybrid');
        if (hybridGroup.length === 0) {
          val = 100;
        } else {
          const compliantCount = hybridGroup.filter((e) => {
            const d = computeEmployeeDiscrepancy({
              employee: e,
              month: currentMonth,
              todayIST,
              workLocationRecords,
              attendanceRecords: attendance,
              leaveApplications,
              extraWfhRequests,
              regularisationRequests,
              companySchedule,
              employeeOverride: employeeOverrides[e.employeeId],
              holidays,
              workspaces,
              shifts,
            });
            return d.slabCode === 'COMPLIANT';
          }).length;
          val = Math.round((compliantCount / hybridGroup.length) * 100);
        }
      } else if (m === 'leave_utilisation') {
        val = leaveApplications
          .filter((l) => l.status === 'Approved' && groupEmps.some((e) => e.employeeId === l.employeeId))
          .reduce((acc, l) => acc + l.workingDays, 0);
      }
      rows.push({ name: groupName, value: val });
    }
    return rows.sort((a, b) => b.value - a.value);
  };

  const chartData = useMemo(
    () => computeChartSeries(metric, groupBy, wsFilter),
    [metric, groupBy, wsFilter, employees, exits, offers, workspaces, attendance, workLocationRecords, leaveApplications, extraWfhRequests, regularisationRequests]
  );

  const kpiAggregate = useMemo(() => {
    if (chartData.length === 0) return 0;
    if (metric === 'avg_ctc' || metric === 'wfo_compliance' || metric === 'attrition_rate' || metric === 'offer_to_join') {
      return Math.round(chartData.reduce((s, d) => s + d.value, 0) / chartData.length);
    }
    return chartData.reduce((s, d) => s + d.value, 0);
  }, [chartData, metric]);

  const handlePinCurrentChart = async () => {
    if (readOnlyViewer) return;
    const pin: PulsePin = {
      id: `PIN-${Date.now().toString().slice(-6)}`,
      title: pinTitle.trim() || `${METRIC_LABELS[metric]} by ${GROUP_BY_LABELS[groupBy]}`,
      viewMode: 'chart',
      chartType,
      metric,
      groupBy,
      workspaceFilter: wsFilter,
      createdBy: currentEmployee?.fullName || 'Admin',
      createdAt: todayIST,
    };
    await savePulsePin(pin);
  };

  const handleCreateShare = async (e: React.FormEvent) => {
    e.preventDefault();
    const share: PulseShare = {
      id: `SHR-${Date.now().toString().slice(-6)}`,
      title: shareTitle.trim(),
      mode: shareMode,
      includeCtc: isElevated ? shareIncludeCtc : false,
      expiresAt: shareExpiry || undefined,
      revoked: false,
      snapshotSummary:
        shareMode === 'Snapshot'
          ? `Headcount: ${employees.filter((e) => e.employmentStatus !== 'Inactive').length} · Chart: ${METRIC_LABELS[metric]}`
          : undefined,
      createdBy: currentEmployee?.fullName || 'P&C',
      createdAt: todayIST,
    };
    await savePulseShare(share);
    setShareModalOpen(false);
  };

  const handleExportPng = () => {
    const svg = chartContainerRef.current?.querySelector('svg') || null;
    exportSvgElementToPng(svg, `ARL_Pulse_${metric}_${groupBy}.png`);
  };

  const handleExportMultiSheetExcel = () => {
    if (!canExportExcel) return;
    exportWorkbookToXlsx({
      filename: `ARL_Pulse_Analytics_${todayIST}.xlsx`,
      title: 'AgResearch Labs Pulse People Analytics',
      sheets: [
        {
          sheetName: 'Chart Breakdown',
          headers: [GROUP_BY_LABELS[groupBy], METRIC_LABELS[metric]],
          rows: chartData.map((r) => [r.name, r.value]),
        },
        {
          sheetName: 'Workforce Table',
          headers: ['ID', 'Name', 'Department', 'Designation', 'Workspace', 'Status', 'Joined', ...(isElevated ? ['Annual CTC'] : [])],
          rows: scopedEmployees.map((e) => [
            e.employeeId,
            e.fullName,
            e.department,
            e.designation,
            workspaces.find((w) => w.id === e.workspaceId)?.name || 'Greenhouse',
            e.employmentStatus,
            e.joiningDate,
            ...(isElevated ? [e.ctcSummary?.annualCtcInr ?? 0] : []),
          ]),
        },
      ],
      onExportAudit: logExportAudit,
    });
  };

  const availableMetrics = (Object.keys(METRIC_LABELS) as PulseMetricKey[]).filter(
    (k) => k !== 'avg_ctc' || isElevated
  );

  const departments = useMemo(
    () => Array.from(new Set(employees.map((e) => e.department).filter(Boolean))).sort(),
    [employees]
  );

  const renderChartVisual = (type: PulseChartType, data: Array<{ name: string; value: number }>, label: string) => {
    if (type === 'kpi') {
      return (
        <div className="py-12 text-center">
          <p className="text-xs uppercase tracking-wider text-[#5B6352]">{label}</p>
          <p className="font-display text-5xl font-extrabold text-[#6B8F3A] mt-2 tabular-nums">
            {kpiAggregate.toLocaleString('en-IN')}
          </p>
        </div>
      );
    }
    if (type === 'pie') {
      return (
        <ResponsiveContainer width="100%" height={280}>
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius={55} outerRadius={105} paddingAngle={2}>
              {data.map((_, idx) => (
                <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip />
          </PieChart>
        </ResponsiveContainer>
      );
    }
    if (type === 'line') {
      return (
        <ResponsiveContainer width="100%" height={280}>
          <LineChart data={data} margin={{ top: 10, right: 20, left: 0, bottom: 20 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#DCE3D2" />
            <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#5B6352' }} />
            <YAxis tick={{ fontSize: 11, fill: '#5B6352' }} />
            <Tooltip />
            <Line type="monotone" dataKey="value" name={label} stroke="#6B8F3A" strokeWidth={2.5} dot={{ r: 4 }} />
          </LineChart>
        </ResponsiveContainer>
      );
    }
    return (
      <ResponsiveContainer width="100%" height={280}>
        <BarChart data={data} margin={{ top: 10, right: 20, left: 0, bottom: 20 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#DCE3D2" vertical={false} />
          <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#5B6352' }} />
          <YAxis tick={{ fontSize: 11, fill: '#5B6352' }} />
          <Tooltip />
          <Bar dataKey="value" name={label} fill="#6B8F3A" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    );
  };

  return (
    <Layout title="Pulse Analytics" breadcrumbs={[{ label: 'Live Workforce Charts, Tables & Shared Reports' }]}>
      <div className="space-y-5">
        {/* Top Bar */}
        <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-xl p-1.5 flex flex-wrap items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-1 overflow-x-auto">
            {[
              { id: 'dashboard' as const, label: `Pinned Dashboard (${pulsePins.length})`, icon: LayoutGrid },
              { id: 'chart_builder' as const, label: 'Chart Builder', icon: BarChart3 },
              { id: 'table_builder' as const, label: 'Table Builder', icon: Table2 },
              { id: 'shares' as const, label: `Shared Reports (${pulseShares.length})`, icon: Share2 },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
                    activeTab === t.id
                      ? 'bg-[#6B8F3A] text-white'
                      : 'text-[#5B6352] hover:bg-[#F7F5EC] dark:hover:bg-[#26301B]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#DCE3D2] rounded-lg hover:bg-[#F7F5EC]"
            >
              <Printer className="w-3.5 h-3.5 text-[#5B6352]" />
              Print / PDF
            </button>
            {!readOnlyViewer && (
              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#DCE3D2] rounded-lg hover:bg-[#F7F5EC]"
              >
                <Share2 className="w-3.5 h-3.5 text-[#6B8F3A]" />
                Share Report
              </button>
            )}
            {canExportExcel && (
              <button
                type="button"
                onClick={handleExportMultiSheetExcel}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#6B8F3A] rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Export .xlsx
              </button>
            )}
          </div>
        </div>

        {/* TAB 1: PINNED DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {pulsePins.map((pin) => {
              const data = computeChartSeries(pin.metric, pin.groupBy, pin.workspaceFilter || 'ALL');
              return (
                <div
                  key={pin.id}
                  className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-bold">{pin.title}</h3>
                      <p className="text-[11px] text-[#5B6352]">
                        {METRIC_LABELS[pin.metric]} · Grouped by {GROUP_BY_LABELS[pin.groupBy]}
                      </p>
                    </div>
                    {!readOnlyViewer && (
                      <button
                        type="button"
                        onClick={() => void deletePulsePin(pin.id)}
                        className="p-1.5 text-[#5B6352] hover:text-[#A3251E] rounded-lg"
                        title="Unpin tile"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  {renderChartVisual(pin.chartType || 'bar', data, METRIC_LABELS[pin.metric])}
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 2: CHART BUILDER */}
        {activeTab === 'chart_builder' && (
          <div className="space-y-5">
            <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs no-print">
              <div>
                <label className="block font-medium mb-1">Metric</label>
                <select
                  value={metric}
                  onChange={(e) => setMetric(e.target.value as PulseMetricKey)}
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                >
                  {availableMetrics.map((k) => (
                    <option key={k} value={k}>
                      {METRIC_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Group By</label>
                <select
                  value={groupBy}
                  onChange={(e) => setGroupBy(e.target.value as PulseGroupBy)}
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                >
                  {(Object.keys(GROUP_BY_LABELS) as PulseGroupBy[]).map((g) => (
                    <option key={g} value={g}>
                      {GROUP_BY_LABELS[g]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Chart Type</label>
                <select
                  value={chartType}
                  onChange={(e) => setChartType(e.target.value as PulseChartType)}
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                >
                  <option value="bar">Bar Chart</option>
                  <option value="pie">Donut / Pie</option>
                  <option value="line">Line Chart</option>
                  <option value="kpi">KPI Card</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Workspace</label>
                <select
                  value={wsFilter}
                  onChange={(e) => setWsFilter(e.target.value)}
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                >
                  <option value="ALL">All Workspaces</option>
                  {workspaces.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Tile Title</label>
                <input
                  type="text"
                  value={pinTitle}
                  onChange={(e) => setPinTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white dark:bg-[#26301B]"
                />
              </div>
            </div>

            <div
              ref={chartContainerRef}
              className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold">{pinTitle || METRIC_LABELS[metric]}</h3>
                  <p className="text-xs text-[#5B6352]">
                    {METRIC_LABELS[metric]} grouped by {GROUP_BY_LABELS[groupBy]}
                  </p>
                </div>
                <div className="flex items-center gap-2 no-print">
                  <button
                    type="button"
                    onClick={handleExportPng}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#DCE3D2] rounded-lg hover:bg-[#F7F5EC]"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-[#6B8F3A]" />
                    Export PNG
                  </button>
                  {!readOnlyViewer && (
                    <button
                      type="button"
                      onClick={() => void handlePinCurrentChart()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#6B8F3A] rounded-lg"
                    >
                      <Pin className="w-3.5 h-3.5" />
                      Pin to Dashboard
                    </button>
                  )}
                </div>
              </div>

              {renderChartVisual(chartType, chartData, METRIC_LABELS[metric])}
            </div>
          </div>
        )}

        {/* TAB 3: TABLE BUILDER */}
        {activeTab === 'table_builder' && (
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-[#DCE3D2] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                {[
                  { id: 'employeeId', label: 'ID' },
                  { id: 'fullName', label: 'Name' },
                  { id: 'department', label: 'Department' },
                  { id: 'designation', label: 'Designation' },
                  { id: 'workspace', label: 'Workspace' },
                  { id: 'reportingManager', label: 'Manager' },
                  { id: 'joiningDate', label: 'Joined' },
                  { id: 'employmentStatus', label: 'Status' },
                  { id: 'wfoRate', label: 'Hybrid WFO Done' },
                  ...(isElevated ? [{ id: 'ctc', label: 'Annual CTC' }] : []),
                ].map((col) => (
                  <label key={col.id} className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedCols.includes(col.id)}
                      onChange={() =>
                        setSelectedCols((prev) =>
                          prev.includes(col.id) ? prev.filter((c) => c !== col.id) : [...prev, col.id]
                        )
                      }
                    />
                    <span>{col.label}</span>
                  </label>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="px-2.5 py-1.5 border border-[#DCE3D2] rounded-lg bg-white"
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
                  <tr className="bg-[#F7F5EC] border-b border-[#DCE3D2] text-[#5B6352]">
                    {selectedCols.includes('employeeId') && <th className="py-3 px-4">ID</th>}
                    {selectedCols.includes('fullName') && <th className="py-3 px-4">Name</th>}
                    {selectedCols.includes('department') && <th className="py-3 px-4">Department</th>}
                    {selectedCols.includes('designation') && <th className="py-3 px-4">Designation</th>}
                    {selectedCols.includes('workspace') && <th className="py-3 px-4">Workspace</th>}
                    {selectedCols.includes('reportingManager') && <th className="py-3 px-4">Manager</th>}
                    {selectedCols.includes('joiningDate') && <th className="py-3 px-4">Joined</th>}
                    {selectedCols.includes('employmentStatus') && <th className="py-3 px-4">Status</th>}
                    {selectedCols.includes('wfoRate') && <th className="py-3 px-4">WFO Done</th>}
                    {isElevated && selectedCols.includes('ctc') && <th className="py-3 px-4">Annual CTC</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3D2]/60">
                  {scopedEmployees.map((e) => {
                    const comp = computeEmployeeDiscrepancy({
                      employee: e,
                      month: currentMonth,
                      todayIST,
                      workLocationRecords,
                      attendanceRecords: attendance,
                      leaveApplications,
                      extraWfhRequests,
                      regularisationRequests,
                      companySchedule,
                      employeeOverride: employeeOverrides[e.employeeId],
                      holidays,
                      workspaces,
                      shifts,
                    });
                    return (
                      <tr key={e.employeeId}>
                        {selectedCols.includes('employeeId') && <td className="py-2.5 px-4 font-mono-tabular">{e.employeeId}</td>}
                        {selectedCols.includes('fullName') && <td className="py-2.5 px-4 font-semibold">{e.fullName}</td>}
                        {selectedCols.includes('department') && <td className="py-2.5 px-4">{e.department}</td>}
                        {selectedCols.includes('designation') && <td className="py-2.5 px-4">{e.designation}</td>}
                        {selectedCols.includes('workspace') && (
                          <td className="py-2.5 px-4">
                            {workspaces.find((w) => w.id === e.workspaceId)?.name || 'Greenhouse'}
                          </td>
                        )}
                        {selectedCols.includes('reportingManager') && (
                          <td className="py-2.5 px-4">{e.reportingManager || '—'}</td>
                        )}
                        {selectedCols.includes('joiningDate') && <td className="py-2.5 px-4 font-mono-tabular">{e.joiningDate}</td>}
                        {selectedCols.includes('employmentStatus') && <td className="py-2.5 px-4">{e.employmentStatus}</td>}
                        {selectedCols.includes('wfoRate') && (
                          <td className="py-2.5 px-4 font-mono-tabular">
                            {comp.workspaceType === 'On-site' ? 'On-site' : `${comp.officeDaysDone}/${comp.targetOfficeDays}`}
                          </td>
                        )}
                        {isElevated && selectedCols.includes('ctc') && (
                          <td className="py-2.5 px-4 font-mono-tabular">
                            {e.ctcSummary?.annualCtcInr ? `₹${e.ctcSummary.annualCtcInr.toLocaleString('en-IN')}` : '—'}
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

        {/* TAB 4: VIEW-ONLY SHARED REPORTS */}
        {activeTab === 'shares' && (
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE3D2] flex items-center justify-between">
              <h3 className="font-display text-sm font-bold">View-Only Shared Reports</h3>
              {!readOnlyViewer && (
                <button
                  type="button"
                  onClick={() => setShareModalOpen(true)}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#6B8F3A] rounded-lg"
                >
                  New Share Link
                </button>
              )}
            </div>
            {pulseShares.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5B6352]">No view-only report links created yet.</div>
            ) : (
              <div className="divide-y divide-[#DCE3D2]/60">
                {pulseShares.map((s) => (
                  <div key={s.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold">{s.title}</span>
                        <span className="px-2 py-0.5 rounded bg-[#E9EFDC] text-[10px] font-semibold">{s.mode}</span>
                        {s.includeCtc && (
                          <span className="px-2 py-0.5 rounded bg-[#FFD6D6] text-[#7E2A17] text-[10px] font-semibold">
                            Includes CTC
                          </span>
                        )}
                        {s.revoked && (
                          <span className="px-2 py-0.5 rounded bg-[#F7F5EC] text-[#A3251E] text-[10px] font-semibold">
                            Revoked
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#5B6352] mt-0.5">
                        Created by {s.createdBy} on {s.createdAt}
                        {s.expiresAt ? ` · Expires ${s.expiresAt}` : ''}
                        {s.snapshotSummary ? ` · ${s.snapshotSummary}` : ''}
                      </p>
                    </div>
                    {!readOnlyViewer && !s.revoked && (
                      <button
                        type="button"
                        onClick={() => void savePulseShare({ ...s, revoked: true })}
                        className="px-3 py-1 text-[11px] font-medium text-[#A3251E] border border-[#F5C6C4] rounded-lg"
                      >
                        Revoke Link
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create Share Modal */}
      {shareModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/45 p-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl shadow-xl max-w-md w-full p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3D2]">
              <h3 className="font-display text-sm font-bold">Share View-Only Pulse Report</h3>
              <button type="button" onClick={() => setShareModalOpen(false)}>
                <X className="w-4 h-4 text-[#5B6352]" />
              </button>
            </div>
            <form onSubmit={handleCreateShare} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Report Title *</label>
                <input
                  required
                  type="text"
                  value={shareTitle}
                  onChange={(e) => setShareTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Share Mode</label>
                  <select
                    value={shareMode}
                    onChange={(e) => setShareMode(e.target.value as 'Live' | 'Snapshot')}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white"
                  >
                    <option value="Live">Live Syncing View</option>
                    <option value="Snapshot">Point-in-Time Snapshot</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Expiry Date (Optional)</label>
                  <input
                    type="date"
                    value={shareExpiry}
                    onChange={(e) => setShareExpiry(e.target.value)}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
              {isElevated && (
                <div className="p-3 rounded-xl bg-[#FDF2F2] border border-[#F5C6C4] space-y-1.5">
                  <label className="flex items-center gap-2 font-semibold text-[#A3251E] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={shareIncludeCtc}
                      onChange={(e) => setShareIncludeCtc(e.target.checked)}
                    />
                    Include Compensation / CTC Figures
                  </label>
                  <p className="text-[11px] text-[#7E2A17] flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    Warning: Compensation data will be visible to anyone with this share link.
                  </p>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShareModalOpen(false)} className="px-4 py-2 border border-[#DCE3D2] rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#6B8F3A] rounded-lg">
                  Generate Share Link
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
};
