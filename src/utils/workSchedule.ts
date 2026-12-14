import {
  DayName,
  Employee,
  Holiday,
  ShiftConfig,
  WeekKey,
  WeeklyScheduleMatrix,
  WorkSchedule,
  Workspace,
} from '../types/hrms';
import {
  getDayNameFromDateStr,
  getSaturdayOfWeekIST,
  getWeekOfMonthFromDateStr,
} from './istDate';

export const DEFAULT_WEEKLY_MATRIX: WeeklyScheduleMatrix = {
  WEEK_1: {
    Monday: 'WFO',
    Tuesday: 'WFH',
    Wednesday: 'WFO',
    Thursday: 'WFH',
    Friday: 'WFO',
    Saturday: 'WFH',
  },
  WEEK_2: {
    Monday: 'WFO',
    Tuesday: 'WFH',
    Wednesday: 'WFO',
    Thursday: 'WFO',
    Friday: 'WFO',
    Saturday: 'Weekly Off',
  },
  WEEK_3: {
    Monday: 'WFO',
    Tuesday: 'WFH',
    Wednesday: 'WFO',
    Thursday: 'WFH',
    Friday: 'WFO',
    Saturday: 'WFH',
  },
  WEEK_4: {
    Monday: 'WFO',
    Tuesday: 'WFH',
    Wednesday: 'WFO',
    Thursday: 'WFO',
    Friday: 'WFO',
    Saturday: 'Weekly Off',
  },
};

export const DEFAULT_COMPANY_SCHEDULE: WorkSchedule = {
  id: 'company_default',
  scope: 'COMPANY_DEFAULT',
  name: 'Greenhouse Hybrid Schedule (Saturday-Driven)',
  weeks: DEFAULT_WEEKLY_MATRIX,
  fifthWeekRule: 'WEEK_1',
  weeklyOffDays: ['Sunday'],
};

/**
 * Returns whether the given YYYY-MM-DD date is the 2nd or 4th Saturday of its own calendar month.
 */
export function isSecondOrFourthSaturday(dateStr: string): boolean {
  if (getDayNameFromDateStr(dateStr) !== 'Saturday') return false;
  const weekNum = getWeekOfMonthFromDateStr(dateStr);
  return weekNum === 2 || weekNum === 4;
}

/**
 * Spec Section 3.1:
 * A week's type is determined dynamically by its own Saturday (using that Saturday's month!).
 * If the Saturday of this Mon–Sun week is a 2nd or 4th Saturday (off), Thursday converts to WFO.
 * Across month-end, e.g., Thu May 30 -> Sat Jun 1 (1st Saturday of June) => normal week (Thu stays WFH).
 */
export function isConvertedThursday(dateStr: string): boolean {
  if (getDayNameFromDateStr(dateStr) !== 'Thursday') return false;
  const weeksSaturday = getSaturdayOfWeekIST(dateStr);
  return isSecondOrFourthSaturday(weeksSaturday);
}

export function holidayAppliesToWorkspace(holiday: Holiday, workspaceId?: string): boolean {
  if (!holiday.appliesTo || holiday.appliesTo === 'All') return true;
  if (!workspaceId) return true;
  return holiday.appliesTo === workspaceId;
}

export function resolveScheduledWorkLocation(
  dateStr: string,
  companySchedule: WorkSchedule,
  employeeOverride: WorkSchedule | undefined,
  holidays: Holiday[],
  workspace?: Workspace,
  shift?: ShiftConfig
): 'WFO' | 'WFH' | 'ON_SITE' | 'Weekly Off' | 'Holiday' {
  if (holidays.some((h) => h.date === dateStr && holidayAppliesToWorkspace(h, workspace?.id))) {
    return 'Holiday';
  }

  const dayName = getDayNameFromDateStr(dateStr);

  // Check shift-configured weekly offs first (enables future Farm weekly off config with zero code changes)
  if (shift && shift.weeklyOffDays.includes(dayName)) {
    return 'Weekly Off';
  }

  if (dayName === 'Sunday') {
    return 'Weekly Off';
  }

  // On-site workspaces (e.g., Farm 1, Farm 2) do not use Hybrid WFO/WFH rules
  if (workspace?.type === 'On-site') {
    if (dayName === 'Saturday' && !shift?.weeklyOffDays.length) {
      return isSecondOrFourthSaturday(dateStr) ? 'Weekly Off' : 'ON_SITE';
    }
    return 'ON_SITE';
  }

  // Hybrid workspace: apply dynamic Saturday-driven rule if using company default without explicit override
  if (!employeeOverride) {
    if (dayName === 'Saturday') {
      return isSecondOrFourthSaturday(dateStr) ? 'Weekly Off' : 'WFH';
    }
    if (dayName === 'Monday' || dayName === 'Wednesday' || dayName === 'Friday') {
      return 'WFO';
    }
    if (dayName === 'Tuesday') {
      return 'WFH';
    }
    if (dayName === 'Thursday') {
      return isConvertedThursday(dateStr) ? 'WFO' : 'WFH';
    }
  }

  const activeSchedule = employeeOverride || companySchedule || DEFAULT_COMPANY_SCHEDULE;
  if (activeSchedule.weeklyOffDays.includes(dayName)) {
    return 'Weekly Off';
  }

  const weekNum = getWeekOfMonthFromDateStr(dateStr);
  const weekKey: WeekKey =
    weekNum === 1
      ? 'WEEK_1'
      : weekNum === 2
      ? 'WEEK_2'
      : weekNum === 3
      ? 'WEEK_3'
      : weekNum === 4
      ? 'WEEK_4'
      : activeSchedule.fifthWeekRule || 'WEEK_1';

  if (dayName === 'Saturday') {
    const satMode = activeSchedule.weeks[weekKey]?.Saturday;
    if (satMode) return satMode;
    return isSecondOrFourthSaturday(dateStr) ? 'Weekly Off' : 'WFH';
  }

  return activeSchedule.weeks[weekKey]?.[dayName] || 'WFO';
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function validateShiftConfig(shift: Partial<ShiftConfig>): string | null {
  if (!shift.name?.trim()) return 'Shift name is required.';
  if (!shift.checkInOpens || !shift.startTime || !shift.checkInDeadline || !shift.endTime) {
    return 'All four shift timings (Opens, Start, Deadline, End) are required.';
  }
  const opens = timeToMinutes(shift.checkInOpens);
  const start = timeToMinutes(shift.startTime);
  const deadline = timeToMinutes(shift.checkInDeadline);

  // Allow overnight shift check-in windows (e.g., 21:30 opens, 22:00 start, 23:00 deadline, 06:00 end)
  const isOvernightShift = timeToMinutes(shift.endTime) < start;
  if (!isOvernightShift) {
    if (opens > start) {
      return 'Check-in opens time must be on or before shift start time.';
    }
    if (deadline < start) {
      return 'Check-in deadline must be on or after shift start time.';
    }
  }
  return null;
}

/**
 * Checks whether current IST time (HH:mm) is within the employee's active shift check-in window.
 * Supports overnight shifts cleanly.
 */
export function resolveShiftCheckInWindowState(
  currentTimeIST: string,
  shift?: ShiftConfig
): {
  status: 'BEFORE_OPEN' | 'OPEN' | 'PAST_DEADLINE';
  opens: string;
  deadline: string;
} {
  const opens = shift?.checkInOpens || '09:00';
  const deadline = shift?.checkInDeadline || '11:00';

  const nowM = timeToMinutes(currentTimeIST);
  const openM = timeToMinutes(opens);
  const deadM = timeToMinutes(deadline);

  if (deadM >= openM) {
    if (nowM < openM) return { status: 'BEFORE_OPEN', opens, deadline };
    if (nowM > deadM) return { status: 'PAST_DEADLINE', opens, deadline };
    return { status: 'OPEN', opens, deadline };
  }

  // Overnight check-in window spanning midnight
  if (nowM >= openM || nowM <= deadM) {
    return { status: 'OPEN', opens, deadline };
  }
  if (nowM < openM && nowM > deadM) {
    return { status: 'BEFORE_OPEN', opens, deadline };
  }
  return { status: 'PAST_DEADLINE', opens, deadline };
}

export function computeRemainingUndoSeconds(
  checkInEpochMs: number | undefined,
  serverEpochMs: number,
  undoWindowMinutes: number = 5
): number {
  if (!checkInEpochMs) return 0;
  const elapsedMs = serverEpochMs - checkInEpochMs;
  const windowMs = undoWindowMinutes * 60 * 1000;
  const remainingMs = windowMs - elapsedMs;
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
}

export function resolveEmployeeWorkspaceAndShift(
  employee: Employee,
  workspaces: Workspace[],
  shifts: ShiftConfig[]
): { workspace?: Workspace; shift?: ShiftConfig } {
  const workspace = workspaces.find((w) => w.id === employee.workspaceId) || workspaces[0];
  const shift = shifts.find((s) => s.id === employee.shiftId) || shifts[0];
  return { workspace, shift };
}
