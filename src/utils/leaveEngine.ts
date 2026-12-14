import {
  DayName,
  Employee,
  Holiday,
  LeaveApplication,
  LeaveBalance,
  LeaveCode,
  LeaveDurationType,
  LeaveTransaction,
  LeaveTypeConfig,
} from '../types/hrms';
import {
  diffCalendarDaysIST,
  enumerateDatesIST,
  getDayNameFromDateStr,
} from './istDate';
import { holidayAppliesToWorkspace, isSecondOrFourthSaturday } from './workSchedule';

export const DEFAULT_LEAVE_TYPES: Record<LeaveCode, LeaveTypeConfig> = {
  EL: {
    code: 'EL',
    name: 'Earned Leave (Full day)',
    monthlyCredit: 1.5,
    annualCap: 30,
    maxAccumulationLimit: 30,
    carryoverMonthToMonth: true,
    carryoverYearToYear: true,
    yearEndExpiry: false,
    paid: true,
    active: true,
  },
  EL_HALF: {
    code: 'EL_HALF',
    name: 'Earned Leave (Half day)',
    monthlyCredit: 0,
    carryoverMonthToMonth: true,
    carryoverYearToYear: true,
    yearEndExpiry: false,
    paid: true,
    active: true,
  },
  SC: {
    code: 'SC',
    name: 'Sick / Casual Leave (Full day)',
    monthlyCredit: 1.0,
    carryoverMonthToMonth: true,
    carryoverYearToYear: false,
    yearEndExpiry: true,
    paid: true,
    active: true,
  },
  SC_HALF: {
    code: 'SC_HALF',
    name: 'Sick / Casual Leave (Half day)',
    monthlyCredit: 0,
    carryoverMonthToMonth: true,
    carryoverYearToYear: false,
    yearEndExpiry: true,
    paid: true,
    active: true,
  },
  UNPAID: {
    code: 'UNPAID',
    name: 'Leave Without Pay / Unpaid',
    monthlyCredit: 0,
    carryoverMonthToMonth: false,
    carryoverYearToYear: false,
    yearEndExpiry: false,
    paid: false,
    active: true,
  },
  PATERNITY: {
    code: 'PATERNITY',
    name: 'Paternity Leave (7 working days)',
    monthlyCredit: 0,
    fixedAllowanceDays: 7,
    carryoverMonthToMonth: false,
    carryoverYearToYear: false,
    yearEndExpiry: false,
    paid: true,
    active: true,
  },
  MATERNITY: {
    code: 'MATERNITY',
    name: 'Maternity Leave (26 weeks)',
    monthlyCredit: 0,
    fixedAllowanceDays: 182,
    carryoverMonthToMonth: false,
    carryoverYearToYear: false,
    yearEndExpiry: false,
    paid: true,
    active: true,
  },
  BEREAVEMENT: {
    code: 'BEREAVEMENT',
    name: 'Bereavement Leave (7 working days)',
    monthlyCredit: 0,
    fixedAllowanceDays: 7,
    carryoverMonthToMonth: false,
    carryoverYearToYear: false,
    yearEndExpiry: false,
    paid: true,
    active: true,
  },
  COMP_OFF: {
    code: 'COMP_OFF',
    name: 'Comp Off (Rule pending)',
    monthlyCredit: 0,
    carryoverMonthToMonth: true,
    carryoverYearToYear: false,
    yearEndExpiry: false,
    paid: true,
    parkedPlaceholder: true,
    active: false, // P&C can toggle on once rules are finalized
  },
};

export function roundHalfUnit(val: number): number {
  return Math.round(val * 10) / 10;
}

export function isHalfDayLeaveCode(code: LeaveCode): boolean {
  return code === 'EL_HALF' || code === 'SC_HALF';
}

export function getLeavePoolBucket(code: LeaveCode): 'EL' | 'SC' | 'COMP_OFF' | 'UNPAID' | 'SPECIAL' {
  if (code === 'EL' || code === 'EL_HALF') return 'EL';
  if (code === 'SC' || code === 'SC_HALF') return 'SC';
  if (code === 'COMP_OFF') return 'COMP_OFF';
  if (code === 'UNPAID') return 'UNPAID';
  return 'SPECIAL';
}

export function getApplicableWorkingDates(
  startDate: string,
  endDate: string,
  holidays: Holiday[],
  weeklyOffDays: DayName[] = ['Sunday'],
  workspaceId?: string
): string[] {
  const holidayDates = new Set(
    holidays.filter((h) => holidayAppliesToWorkspace(h, workspaceId)).map((h) => h.date)
  );
  return enumerateDatesIST(startDate, endDate).filter((d) => {
    const dayName = getDayNameFromDateStr(d);
    if (dayName === 'Sunday') return false;
    if (weeklyOffDays.includes(dayName)) return false;
    if (dayName === 'Saturday' && isSecondOrFourthSaturday(d)) return false;
    if (holidayDates.has(d)) return false;
    return true;
  });
}

export function calculateLeaveWorkingDays(
  startDate: string,
  endDate: string,
  durationType: LeaveDurationType,
  holidays: Holiday[],
  weeklyOffDays: DayName[] = ['Sunday'],
  workspaceId?: string,
  leaveCode?: LeaveCode
): number {
  // Maternity leave is 26 calendar weeks when applied
  if (leaveCode === 'MATERNITY') {
    const days = enumerateDatesIST(startDate, endDate).length;
    return days;
  }
  const workingDates = getApplicableWorkingDates(startDate, endDate, holidays, weeklyOffDays, workspaceId);
  if (workingDates.length === 0) return 0;
  if (durationType === 'Half Day' || (leaveCode && isHalfDayLeaveCode(leaveCode))) {
    return workingDates.length === 1 ? 0.5 : workingDates.length - 0.5;
  }
  return workingDates.length;
}

/**
 * Computes effective balance after subtracting Pending requests held against EL / S/C / Comp Off.
 */
export function computeHeldAndUsableBalance(
  balance: LeaveBalance | undefined,
  applications: LeaveApplication[],
  employeeId: string
): {
  elTotal: number;
  elHeld: number;
  elUsable: number;
  scTotal: number;
  scHeld: number;
  scUsable: number;
  compOffTotal: number;
  compOffHeld: number;
  compOffUsable: number;
} {
  const elTotal = balance?.earnedAvailable ?? 0;
  const scTotal = balance?.sickAvailable ?? 0;
  const compOffTotal = balance?.compOffAvailable ?? 0;

  let elHeld = 0;
  let scHeld = 0;
  let compOffHeld = 0;

  for (const app of applications) {
    if (app.employeeId !== employeeId || app.status !== 'Pending') continue;
    const pool = getLeavePoolBucket(app.leaveCode);
    if (pool === 'EL') elHeld = roundHalfUnit(elHeld + app.workingDays);
    if (pool === 'SC') scHeld = roundHalfUnit(scHeld + app.workingDays);
    if (pool === 'COMP_OFF') compOffHeld = roundHalfUnit(compOffHeld + app.workingDays);
  }

  return {
    elTotal,
    elHeld,
    elUsable: roundHalfUnit(Math.max(0, elTotal - elHeld)),
    scTotal,
    scHeld,
    scUsable: roundHalfUnit(Math.max(0, scTotal - scHeld)),
    compOffTotal,
    compOffHeld,
    compOffUsable: roundHalfUnit(Math.max(0, compOffTotal - compOffHeld)),
  };
}

export function validateMaxDaysBack(
  startDate: string,
  todayIST: string,
  maxLeaveDaysBack: number | null | undefined
): string | null {
  if (typeof maxLeaveDaysBack !== 'number' || Number.isNaN(maxLeaveDaysBack) || maxLeaveDaysBack < 0) {
    return null;
  }
  const daysBack = diffCalendarDaysIST(startDate, todayIST);
  if (daysBack > maxLeaveDaysBack) {
    return `Leave cannot be applied more than ${maxLeaveDaysBack} calendar day${maxLeaveDaysBack === 1 ? '' : 's'} back.`;
  }
  return null;
}

export function findOverlappingLeave(
  employeeId: string,
  startDate: string,
  endDate: string,
  applications: LeaveApplication[],
  excludeAppId?: string
): LeaveApplication | undefined {
  return applications.find((app) => {
    if (app.id === excludeAppId) return false;
    if (app.employeeId !== employeeId) return false;
    if (app.status !== 'Pending' && app.status !== 'Approved') return false;
    return !(endDate < app.startDate || startDate > app.endDate);
  });
}

/**
 * Finds other team members (same department or same reporting manager) with Approved or Pending leave overlapping [startDate, endDate].
 */
export function findTeamLeaveOverlaps(
  targetEmployee: Employee,
  startDate: string,
  endDate: string,
  applications: LeaveApplication[],
  employees: Employee[],
  excludeAppId?: string
): Array<{ employeeName: string; startDate: string; endDate: string; status: LeaveApplication['status'] }> {
  const peerIds = new Set(
    employees
      .filter(
        (e) =>
          e.employeeId !== targetEmployee.employeeId &&
          e.employmentStatus !== 'Inactive' &&
          (e.department === targetEmployee.department ||
            (targetEmployee.reportingManagerId && e.reportingManagerId === targetEmployee.reportingManagerId))
      )
      .map((e) => e.employeeId)
  );

  return applications
    .filter(
      (app) =>
        app.id !== excludeAppId &&
        peerIds.has(app.employeeId) &&
        (app.status === 'Pending' || app.status === 'Approved') &&
        !(endDate < app.startDate || startDate > app.endDate)
    )
    .map((app) => ({
      employeeName: app.employeeName,
      startDate: app.startDate,
      endDate: app.endDate,
      status: app.status,
    }));
}

export interface AccrualMutationPlan {
  nextBalance: LeaveBalance;
  transactions: Omit<LeaveTransaction, 'createdAt'>[];
}

/**
 * Generates an idempotent monthly credit, Dec 31 S/C expiry, and Dec 31 30-day EL cap
 * applied BEFORE January 1st +1.5 EL accrual (Spec Section 4).
 */
export function computeEmployeeAccrualPlan(params: {
  employeeId: string;
  ownerUid?: string;
  joiningDate: string;
  currentBalance: LeaveBalance;
  existingPeriodKeys: Set<string>;
  leaveTypes: Record<LeaveCode, LeaveTypeConfig>;
  policyEffectiveDate: string; // YYYY-MM-DD
  creditDayOfMonth: number;
  todayIST: string; // YYYY-MM-DD
  actorUid: string;
}): AccrualMutationPlan | null {
  const {
    employeeId,
    ownerUid,
    joiningDate,
    currentBalance,
    existingPeriodKeys,
    leaveTypes,
    policyEffectiveDate,
    creditDayOfMonth,
    todayIST,
    actorUid,
  } = params;

  const effectiveStart = joiningDate > policyEffectiveDate ? joiningDate : policyEffectiveDate;
  const startMonth = effectiveStart.slice(0, 7);
  const currentMonth = todayIST.slice(0, 7);
  const currentDay = Number(todayIST.slice(8, 10));

  if (startMonth > currentMonth) return null;

  let sickCredited = currentBalance.sickCredited;
  const sickUsed = currentBalance.sickUsed;
  let sickAvailable = currentBalance.sickAvailable;
  let earnedCredited = currentBalance.earnedCredited;
  const earnedUsed = currentBalance.earnedUsed;
  let earnedAvailable = currentBalance.earnedAvailable;
  let lastCreditedMonth = currentBalance.lastCreditedMonth || '';
  let lastExpiryYear = currentBalance.lastExpiryYear || 0;

  const transactions: Omit<LeaveTransaction, 'createdAt'>[] = [];

  let [y, m] = startMonth.split('-').map(Number);
  const [endY, endM] = currentMonth.split('-').map(Number);
  const elCarryCap = leaveTypes.EL.annualCap ?? leaveTypes.EL.maxAccumulationLimit ?? 30;

  while (y < endY || (y === endY && m <= endM)) {
    const ym = `${y}-${String(m).padStart(2, '0')}`;
    const isCurrentMonth = ym === currentMonth;

    if (isCurrentMonth && currentDay < creditDayOfMonth) {
      break;
    }

    // Dec 31 Year-End Rule BEFORE Jan 1 accrual:
    // 1) S/C expires completely to 0
    // 2) EL is capped at 30 days on Dec 31 BEFORE Jan 1 +1.5 EL accrual runs!
    if (m === 1) {
      const prevYear = y - 1;
      const expiryKey = `${employeeId}_EXPIRY_${prevYear}_SC`;
      if (
        leaveTypes.SC.yearEndExpiry &&
        prevYear >= Number(startMonth.slice(0, 4)) &&
        !existingPeriodKeys.has(expiryKey)
      ) {
        if (sickAvailable > 0) {
          const expiredAmount = roundHalfUnit(sickAvailable);
          sickAvailable = 0;
          transactions.push({
            id: `expiry_${employeeId}_${prevYear}_SC`,
            employeeId,
            ownerUid,
            leaveCode: 'SC',
            txType: 'Year-end Expiry',
            credits: 0,
            debits: expiredAmount,
            balanceAfter: 0,
            date: `${prevYear}-12-31`,
            periodKey: expiryKey,
            description: `Year-end Sick / Casual Leave expiry for ${prevYear}`,
            actorUid,
          });
        }
        lastExpiryYear = prevYear;
      }

      const elCapKey = `${employeeId}_CAP_${prevYear}_EL`;
      if (
        elCarryCap > 0 &&
        prevYear >= Number(startMonth.slice(0, 4)) &&
        !existingPeriodKeys.has(elCapKey)
      ) {
        if (earnedAvailable > elCarryCap) {
          const excess = roundHalfUnit(earnedAvailable - elCarryCap);
          earnedAvailable = elCarryCap;
          transactions.push({
            id: `cap_${employeeId}_${prevYear}_EL`,
            employeeId,
            ownerUid,
            leaveCode: 'EL',
            txType: 'Year-end EL Cap',
            credits: 0,
            debits: excess,
            balanceAfter: elCarryCap,
            date: `${prevYear}-12-31`,
            periodKey: elCapKey,
            description: `Dec 31 carry-forward cap (${elCarryCap} days max before Jan 1 accrual)`,
            actorUid,
          });
        }
      }
    }

    const creditDateStr = `${ym}-${String(Math.min(Math.max(creditDayOfMonth, 1), 28)).padStart(2, '0')}`;

    // Credit Sick / Casual Leave (also check legacy _SL key to avoid double-crediting migrated employees)
    const scKey = `${employeeId}_CREDIT_${ym}_SC`;
    const legacySlKey = `${employeeId}_CREDIT_${ym}_SL`;
    if (leaveTypes.SC.active && !existingPeriodKeys.has(scKey) && !existingPeriodKeys.has(legacySlKey)) {
      const scAmt = roundHalfUnit(leaveTypes.SC.monthlyCredit);
      sickCredited = roundHalfUnit(sickCredited + scAmt);
      sickAvailable = roundHalfUnit(sickAvailable + scAmt);
      transactions.push({
        id: `credit_${employeeId}_${ym.replace('-', '_')}_SC`,
        employeeId,
        ownerUid,
        leaveCode: 'SC',
        txType: 'Monthly Credit',
        credits: scAmt,
        debits: 0,
        balanceAfter: sickAvailable,
        date: creditDateStr,
        periodKey: scKey,
        description: `Monthly Sick / Casual Leave credit for ${ym}`,
        actorUid,
      });
    }

    // Credit Earned Leave (+1.5/month)
    const elKey = `${employeeId}_CREDIT_${ym}_EL`;
    if (leaveTypes.EL.active && !existingPeriodKeys.has(elKey)) {
      const elAmt = roundHalfUnit(leaveTypes.EL.monthlyCredit);
      if (elAmt > 0) {
        earnedCredited = roundHalfUnit(earnedCredited + elAmt);
        earnedAvailable = roundHalfUnit(earnedAvailable + elAmt);
        transactions.push({
          id: `credit_${employeeId}_${ym.replace('-', '_')}_EL`,
          employeeId,
          ownerUid,
          leaveCode: 'EL',
          txType: 'Monthly Credit',
          credits: elAmt,
          debits: 0,
          balanceAfter: earnedAvailable,
          date: creditDateStr,
          periodKey: elKey,
          description: `Monthly Earned Leave credit for ${ym}`,
          actorUid,
        });
      }
    }

    lastCreditedMonth = ym;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }

  if (transactions.length === 0) return null;

  return {
    nextBalance: {
      ...currentBalance,
      employeeId,
      ownerUid,
      sickCredited,
      sickUsed,
      sickAvailable,
      earnedCredited,
      earnedUsed,
      earnedAvailable,
      lastCreditedMonth,
      lastExpiryYear: lastExpiryYear || currentBalance.lastExpiryYear,
    },
    transactions,
  };
}
