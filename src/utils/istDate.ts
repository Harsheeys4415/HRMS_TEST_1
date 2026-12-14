import { DayName } from '../types/hrms';

const IST_TIMEZONE = 'Asia/Kolkata';

const DAY_NAMES: DayName[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export interface ServerISTClock {
  timezone: string;
  iso: string;
  dateStr: string;
  timeStr: string; // HH:mm
  hhmmss: string;
  epochMs: number;
}

/**
 * Returns today's date string in YYYY-MM-DD anchored strictly to Asia/Kolkata (IST).
 */
export function getTodayIST(referenceDate: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(referenceDate);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getTimeIST(referenceDate: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(referenceDate);

  const h = parts.find((p) => p.type === 'hour')?.value ?? '09';
  const m = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${h === '24' ? '00' : h}:${m}`;
}

export function getCurrentMonthIST(referenceDate: Date = new Date()): string {
  return getTodayIST(referenceDate).slice(0, 7);
}

export function getCurrentYearIST(referenceDate: Date = new Date()): number {
  return Number(getTodayIST(referenceDate).slice(0, 4));
}

export function getDayOfMonthIST(dateStr: string): number {
  return Number(dateStr.slice(8, 10));
}

/**
 * Parses YYYY-MM-DD as UTC noon to avoid local DST/timezone shifts when extracting calendar weekday.
 */
export function parseISODateSafe(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}

export function getDayNameFromDateStr(dateStr: string): DayName {
  const dt = parseISODateSafe(dateStr);
  return DAY_NAMES[dt.getUTCDay()];
}

export function getWeekOfMonthFromDateStr(dateStr: string): 1 | 2 | 3 | 4 | 5 {
  const day = Number(dateStr.slice(8, 10));
  if (day <= 7) return 1;
  if (day <= 14) return 2;
  if (day <= 21) return 3;
  if (day <= 28) return 4;
  return 5;
}

export function enumerateDatesIST(startDate: string, endDate: string): string[] {
  if (!startDate || !endDate || startDate > endDate) return [];
  const result: string[] = [];
  const cursor = parseISODateSafe(startDate);
  const end = parseISODateSafe(endDate);
  let safety = 0;
  while (cursor.getTime() <= end.getTime() && safety < 420) {
    const y = cursor.getUTCFullYear();
    const m = String(cursor.getUTCMonth() + 1).padStart(2, '0');
    const d = String(cursor.getUTCDate()).padStart(2, '0');
    result.push(`${y}-${m}-${d}`);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    safety += 1;
  }
  return result;
}

export function addDaysIST(dateStr: string, offsetDays: number): string {
  const dt = parseISODateSafe(dateStr);
  dt.setUTCDate(dt.getUTCDate() + offsetDays);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addMonthsIST(dateStr: string, months: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, d, 12, 0, 0));
  const ty = target.getUTCFullYear();
  const tm = String(target.getUTCMonth() + 1).padStart(2, '0');
  const td = String(target.getUTCDate()).padStart(2, '0');
  return `${ty}-${tm}-${td}`;
}

export function diffCalendarDaysIST(fromDateStr: string, toDateStr: string): number {
  const from = parseISODateSafe(fromDateStr);
  const to = parseISODateSafe(toDateStr);
  return Math.round((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000));
}

/**
 * Finds the Saturday (YYYY-MM-DD) belonging to the Mon–Sun calendar week containing dateStr.
 * Monday = +5, Tuesday = +4, Wednesday = +3, Thursday = +2, Friday = +1, Saturday = 0, Sunday = -1.
 */
export function getSaturdayOfWeekIST(dateStr: string): string {
  const dt = parseISODateSafe(dateStr);
  const dow = dt.getUTCDay(); // 0=Sun..6=Sat
  const offset = dow === 0 ? -1 : 6 - dow;
  return addDaysIST(dateStr, offset);
}

export function getDaysInMonth(yearMonth: string): string[] {
  const [year, month] = yearMonth.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dates: string[] = [];
  for (let d = 1; d <= lastDay; d += 1) {
    dates.push(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return dates;
}

export function formatReadableDate(dateStr: string): string {
  if (!dateStr) return '—';
  const dt = parseISODateSafe(dateStr);
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatMonthLabel(yearMonth: string): string {
  if (!yearMonth) return '—';
  const dt = parseISODateSafe(`${yearMonth}-01`);
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatTimestampIST(ts: unknown): string {
  if (!ts) return '—';
  let date: Date | null = null;
  if (typeof ts === 'string') {
    date = new Date(ts);
  } else if (ts instanceof Date) {
    date = ts;
  } else if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    date = (ts as { toDate: () => Date }).toDate();
  }
  if (!date || Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatMinutesToHours(minutes?: number): string {
  if (!minutes || minutes <= 0) return '—';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}
