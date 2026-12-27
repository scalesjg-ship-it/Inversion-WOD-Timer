/**
 * Holiday date windows for Auto (by date).
 *
 * Dates are the device's local calendar day. Edit the windows here; the timer
 * reads this file and nothing else for "which holiday is today".
 *
 * Windows are inclusive. New Year's crosses the year boundary (Dec 31 and Jan 1).
 * Thanksgiving is the fourth Thursday of November, plus the Friday after it.
 */

export type HolidayId =
  | 'newYear'
  | 'valentine'
  | 'stPatrick'
  | 'cinco'
  | 'july4'
  | 'halloween'
  | 'thanksgiving'
  | 'christmas';

export interface HolidayWindow {
  id: HolidayId;
  name: string;
  /** Human-readable window, shown in comments and tests. */
  window: string;
}

export const HOLIDAY_WINDOWS: readonly HolidayWindow[] = [
  { id: 'newYear', name: "New Year's", window: 'Dec 31–Jan 1' },
  { id: 'valentine', name: "Valentine's Day", window: 'Feb 14' },
  { id: 'stPatrick', name: "St. Patrick's Day", window: 'Mar 17' },
  { id: 'cinco', name: 'Cinco de Mayo', window: 'May 5' },
  { id: 'july4', name: 'July 4th', window: 'Jul 3–4' },
  { id: 'halloween', name: 'Halloween', window: 'Oct 28–31' },
  { id: 'thanksgiving', name: 'Thanksgiving', window: '4th Thursday of November and the Friday after' },
  { id: 'christmas', name: 'Christmas', window: 'Dec 20–26' },
];

export const HOLIDAY_IDS: readonly HolidayId[] = HOLIDAY_WINDOWS.map((holiday) => holiday.id);

export function isHolidayId(value: unknown): value is HolidayId {
  return HOLIDAY_IDS.some((id) => id === value);
}

/** Local Y-M-D so a UTC timestamp near midnight does not pick the wrong day. */
export function localCalendarDay(date: Date): { year: number; month: number; day: number } {
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

/**
 * Fourth Thursday of November. November 1 weekday: 0 Sunday … 4 Thursday.
 * First Thursday is day 1 + ((4 - weekday + 7) % 7); the fourth is 21 days later.
 */
export function thanksgivingDay(year: number): number {
  const weekday = new Date(year, 10, 1).getDay();
  const firstThursday = 1 + ((4 - weekday + 7) % 7);
  return firstThursday + 21;
}

export function holidayOnDate(date: Date): HolidayId | null {
  const { year, month, day } = localCalendarDay(date);
  if (!Number.isFinite(year) || month < 1 || month > 12 || day < 1 || day > 31) return null;

  if ((month === 12 && day === 31) || (month === 1 && day === 1)) return 'newYear';
  if (month === 2 && day === 14) return 'valentine';
  if (month === 3 && day === 17) return 'stPatrick';
  if (month === 5 && day === 5) return 'cinco';
  if (month === 7 && (day === 3 || day === 4)) return 'july4';
  if (month === 10 && day >= 28 && day <= 31) return 'halloween';
  if (month === 11) {
    const thanks = thanksgivingDay(year);
    if (day === thanks || day === thanks + 1) return 'thanksgiving';
  }
  if (month === 12 && day >= 20 && day <= 26) return 'christmas';
  return null;
}

export function holidayName(id: HolidayId): string {
  return HOLIDAY_WINDOWS.find((holiday) => holiday.id === id)?.name ?? id;
}
