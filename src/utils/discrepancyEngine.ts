import {
  AttendanceRecord,
  Employee,
  ExtraWfhRequest,
  Holiday,
  LeaveApplication,
  RegularisationRequest,
  ShiftConfig,
  WorkLocationRecord,
  WorkSchedule,
  Workspace,
} from '../types/hrms';
import { getDaysInMonth } from './istDate';
import { resolveScheduledWorkLocation } from './workSchedule';

export type DiscrepancySlabCode = 'COMPLIANT' | 'SLAB_1' | 'SLAB_2' | 'SLAB_3';

export interface DiscrepancyDeviationDay {
  date: string;
  scheduledLocation: WorkLocationRecord['scheduledLocation'];
  actualLocation: WorkLocationRecord['actualLocation'];
  isException: boolean;
  exceptionReason?: string;
  updatedBy?: string;
}

export interface EmployeeDiscrepancySummary {
  employeeId: string;
  employeeName: string;
  department: string;
  workspaceId: string;
  workspaceType: 'Hybrid' | 'On-site';
  reportingManagerId?: string;
  reportingManager?: string;
  month: string; // YYYY-MM
  slabCode: DiscrepancySlabCode;
  tierLabel: string; // "Compliant", "Discrepancy 1", "Discrepancy 2", "Discrepancy 3"
  shortLabel: string;
  microLabel: string; // "All Green, On Schedule", "Heads Up, 0.5 EL cut", etc.
  penaltyLabel: string;
  accentColor: string; // #74C69D, #F4A261, #E76F51, #B5171E
  glowBgColor: string; // #D8F3DC, #FFF3B0, #FFD6D6, #FFADAD
  textColor: string;
  borderColor: string;
  // Section 2 monthly target compliance fields
  targetOfficeDays: number;
  officeDaysDone: number;
  shortfall: number;
  unapprovedShortDays: number; // flagged if 1–2 short without approved Extra WFH / Regularisation
  approvedExtraWfh: number;
  maxExtraWfhQuota: number;
  regularisationsUsed: number;
  maxRegularisationQuota: number;
  missedCount: number;
  approvedLeaveDays: number;
  // Legacy compatibility alias
  unapprovedDeviations: number;
  unapprovedDays: DiscrepancyDeviationDay[];
  excusedDays: DiscrepancyDeviationDay[];
}

export const DISCREPANCY_SLAB_META: Record<
  DiscrepancySlabCode,
  {
    slabCode: DiscrepancySlabCode;
    tierLabel: string;
    shortLabel: string;
    microLabel: string;
    penaltyLabel: string;
    rangeText: string;
    accentColor: string;
    glowBgColor: string;
    textColor: string;
    borderColor: string;
  }
> = {
  COMPLIANT: {
    slabCode: 'COMPLIANT',
    tierLabel: 'Compliant',
    shortLabel: 'Compliant',
    microLabel: 'All Green, On Schedule',
    penaltyLabel: 'No penalty',
    rangeText: '0–2 short of monthly target',
    accentColor: '#74C69D',
    glowBgColor: '#D8F3DC',
    textColor: '#1E4D33',
    borderColor: '#74C69D',
  },
  SLAB_1: {
    slabCode: 'SLAB_1',
    tierLabel: 'Discrepancy 1',
    shortLabel: 'Level 1',
    microLabel: 'Heads Up, 0.5 EL cut',
    penaltyLabel: '0.5 EL cut',
    rangeText: '3–5 short of monthly target',
    accentColor: '#F4A261',
    glowBgColor: '#FFF3B0',
    textColor: '#7A4A10',
    borderColor: '#F4A261',
  },
  SLAB_2: {
    slabCode: 'SLAB_2',
    tierLabel: 'Discrepancy 2',
    shortLabel: 'Level 2',
    microLabel: 'Action Needed, 1 EL cut',
    penaltyLabel: '1 EL cut',
    rangeText: '6–8 short of monthly target',
    accentColor: '#E76F51',
    glowBgColor: '#FFD6D6',
    textColor: '#7E2A17',
    borderColor: '#E76F51',
  },
  SLAB_3: {
    slabCode: 'SLAB_3',
    tierLabel: 'Discrepancy 3',
    shortLabel: 'Level 3',
    microLabel: 'Policy Alert, 1 payday cut',
    penaltyLabel: "1 day's pay cut",
    rangeText: '9+ short of monthly target',
    accentColor: '#B5171E',
    glowBgColor: '#FFADAD',
    textColor: '#6B0E12',
    borderColor: '#B5171E',
  },
};

export function resolveDiscrepancySlab(shortfall: number): DiscrepancySlabCode {
  if (shortfall <= 2) return 'COMPLIANT';
  if (shortfall <= 5) return 'SLAB_1';
  if (shortfall <= 8) return 'SLAB_2';
  return 'SLAB_3';
}

/**
 * Computes monthly WFO target vs actual office days compliance (Spec Section 2):
 * - Target Office Days = scheduled WFO days in month within [joiningDate, exitDate || monthEnd]
 *   while employee is in a Hybrid workspace, minus approved leave days & matching holidays falling on scheduled WFO days.
 * - Office Days Done = WFO check-ins + approved WFO regularisations in that calendar month (any working day in office counts!).
 * - Shortfall = Math.max(0, targetOfficeDays - officeDaysDone)
 * - Slabs: 0–2 Compliant (first 2 are Extra WFH allowance), 3–5 Level 1 (0.5 EL cut), 6–8 Level 2 (1 EL cut), 9+ Level 3 (1 day's pay cut).
 */
export function computeEmployeeDiscrepancy(params: {
  employee: Employee;
  month: string; // YYYY-MM
  todayIST: string;
  workLocationRecords: WorkLocationRecord[];
  attendanceRecords?: AttendanceRecord[];
  leaveApplications?: LeaveApplication[];
  extraWfhRequests?: ExtraWfhRequest[];
  regularisationRequests?: RegularisationRequest[];
  companySchedule: WorkSchedule;
  employeeOverride?: WorkSchedule;
  holidays: Holiday[];
  workspaces?: Workspace[];
  shifts?: ShiftConfig[];
  maxExtraWfhQuota?: number;
  maxRegularisationQuota?: number;
}): EmployeeDiscrepancySummary {
  const {
    employee,
    month,
    todayIST,
    workLocationRecords,
    attendanceRecords = [],
    leaveApplications = [],
    extraWfhRequests = [],
    regularisationRequests = [],
    companySchedule,
    employeeOverride,
    holidays,
    workspaces = [],
    shifts = [],
    maxExtraWfhQuota = 2,
    maxRegularisationQuota = 3,
  } = params;

  const currentWorkspace = workspaces.find((w) => w.id === employee.workspaceId);
  const previousWorkspace = employee.previousWorkspaceId
    ? workspaces.find((w) => w.id === employee.previousWorkspaceId)
    : undefined;
  const activeShift = shifts.find((s) => s.id === employee.shiftId);

  const monthDates = getDaysInMonth(month);
  const monthStart = monthDates[0];
  const monthEnd = monthDates[monthDates.length - 1];
  const activeFrom = employee.joiningDate > monthStart ? employee.joiningDate : monthStart;
  const activeTo = employee.exitDate && employee.exitDate < monthEnd ? employee.exitDate : monthEnd;

  const locByDate = new Map<string, WorkLocationRecord>();
  for (const r of workLocationRecords) {
    if (r.employeeId === employee.employeeId && r.date.startsWith(month)) {
      locByDate.set(r.date, r);
    }
  }

  const attByDate = new Map<string, AttendanceRecord>();
  for (const a of attendanceRecords) {
    if (a.employeeId === employee.employeeId && a.date.startsWith(month)) {
      attByDate.set(a.date, a);
    }
  }

  const empLeaves = leaveApplications.filter(
    (l) => l.employeeId === employee.employeeId && l.status === 'Approved'
  );
  const isFullLeaveDate = (dateStr: string) =>
    empLeaves.some((l) => l.durationType === 'Full Day' && dateStr >= l.startDate && dateStr <= l.endDate);
  const isHalfLeaveDate = (dateStr: string) =>
    empLeaves.some((l) => l.durationType === 'Half Day' && dateStr >= l.startDate && dateStr <= l.endDate);

  let targetOfficeDays = 0;
  let officeDaysDone = 0;
  let approvedLeaveDays = 0;
  let missedCount = 0;
  const unapprovedDays: DiscrepancyDeviationDay[] = [];
  const excusedDays: DiscrepancyDeviationDay[] = [];

  for (const dateStr of monthDates) {
    if (dateStr < activeFrom || dateStr > activeTo) continue;

    // Respect mid-month workspace transfers so historical days stay under prior workspace
    const dayWorkspace =
      employee.workspaceEffectiveDate &&
      dateStr < employee.workspaceEffectiveDate &&
      previousWorkspace
        ? previousWorkspace
        : currentWorkspace;

    const rec = locByDate.get(dateStr);
    const att = attByDate.get(dateStr);

    const scheduled = resolveScheduledWorkLocation(
      dateStr,
      companySchedule,
      employeeOverride,
      holidays,
      dayWorkspace,
      activeShift
    );

    const onFullLeave = isFullLeaveDate(dateStr) || rec?.actualLocation === 'Leave' || att?.status === 'On Leave';
    const onHalfLeave = isHalfLeaveDate(dateStr);

    if (onFullLeave) {
      approvedLeaveDays += 1;
      continue;
    }

    if (scheduled === 'WFO') {
      // Full-day leave already excluded above; half-day counts as 0.5 leave reduction on scheduled office day
      targetOfficeDays += onHalfLeave ? 0.5 : 1;
      if (onHalfLeave) approvedLeaveDays += 0.5;
    } else if (onHalfLeave) {
      approvedLeaveDays += 0.5;
    }

    // Count Office Days Done: WFO check-in or approved WFO regularisation on ANY working day
    const actualLoc = att?.workLocation || rec?.actualLocation;
    if (actualLoc === 'WFO') {
      officeDaysDone += onHalfLeave ? 0.5 : 1;
    }

    if (dateStr <= todayIST && (att?.missed || rec?.actualLocation === 'Missed')) {
      missedCount += 1;
    }

    // Track WFO -> WFH deviation details for Manager/P&C audit & unapproved flagging
    if (dateStr <= todayIST && scheduled === 'WFO' && actualLoc === 'WFH') {
      const item: DiscrepancyDeviationDay = {
        date: dateStr,
        scheduledLocation: 'WFO',
        actualLocation: 'WFH',
        isException: Boolean(rec?.isException),
        exceptionReason: rec?.exceptionReason,
        updatedBy: rec?.updatedBy,
      };
      if (rec?.isException) {
        excusedDays.push(item);
      } else {
        unapprovedDays.push(item);
      }
    }
  }

  const approvedExtraWfh = extraWfhRequests.filter(
    (r) => r.employeeId === employee.employeeId && r.month === month && r.status === 'Approved'
  ).length;
  const approvedExtraWfhTotal = Math.max(approvedExtraWfh, excusedDays.length);

  const regularisationsUsed = regularisationRequests.filter(
    (r) =>
      r.employeeId === employee.employeeId &&
      r.month === month &&
      (r.status === 'Pending' || r.status === 'Approved')
  ).length;

  const roundedTarget = Math.max(0, Math.round(targetOfficeDays * 10) / 10);
  const roundedDone = Math.round(officeDaysDone * 10) / 10;
  const shortfall =
    currentWorkspace?.type === 'On-site'
      ? 0
      : Math.max(0, Math.round((roundedTarget - roundedDone) * 10) / 10);

  // If employee is 1–2 short without approved Extra WFH requests covering the gap, flag as unapproved
  const unapprovedShortDays =
    shortfall > 0 ? Math.max(0, Math.ceil(shortfall - approvedExtraWfhTotal)) : 0;

  const slabCode = resolveDiscrepancySlab(shortfall);
  const meta = DISCREPANCY_SLAB_META[slabCode];

  return {
    employeeId: employee.employeeId,
    employeeName: employee.fullName,
    department: employee.department,
    workspaceId: employee.workspaceId,
    workspaceType: currentWorkspace?.type || 'Hybrid',
    reportingManagerId: employee.reportingManagerId,
    reportingManager: employee.reportingManager,
    month,
    slabCode,
    tierLabel: meta.tierLabel,
    shortLabel: meta.shortLabel,
    microLabel: meta.microLabel,
    penaltyLabel: meta.penaltyLabel,
    accentColor: meta.accentColor,
    glowBgColor: meta.glowBgColor,
    textColor: meta.textColor,
    borderColor: meta.borderColor,
    targetOfficeDays: roundedTarget,
    officeDaysDone: roundedDone,
    shortfall,
    unapprovedShortDays,
    approvedExtraWfh: approvedExtraWfhTotal,
    maxExtraWfhQuota,
    regularisationsUsed,
    maxRegularisationQuota,
    missedCount,
    approvedLeaveDays,
    unapprovedDeviations: unapprovedShortDays,
    unapprovedDays,
    excusedDays,
  };
}
