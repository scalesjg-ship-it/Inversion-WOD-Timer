import { localCalendarDay } from './holidayCalendar';

/** First crossing after a holiday look appears, so Brand preview can show it. */
export const FESTIVE_FLYOVER_FIRST_DELAY_MS = 2200;
export const FESTIVE_FLYOVER_MIN_WAIT_MS = 45_000;
export const FESTIVE_FLYOVER_MAX_WAIT_MS = 90_000;
export const FESTIVE_FLYOVER_MIN_TRAVEL_MS = 6_000;
export const FESTIVE_FLYOVER_MAX_TRAVEL_MS = 10_000;

export interface FestiveFlyoverRun {
  id: number;
  travelMs: number;
}

export interface FestiveFlyoverSchedule {
  active: FestiveFlyoverRun | null;
  nextAt: number;
  nextId: number;
}

function unit(random: () => number): number {
  const value = random();
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function spanMs(min: number, max: number, random: () => number): number {
  return Math.round(min + unit(random) * (max - min));
}

/** Gap after a flyover finishes, always inside 45–90 seconds. */
export function festiveFlyoverWaitMs(random: () => number = Math.random): number {
  return spanMs(FESTIVE_FLYOVER_MIN_WAIT_MS, FESTIVE_FLYOVER_MAX_WAIT_MS, random);
}

/** How long one crossing lasts, always inside 6–10 seconds. */
export function festiveFlyoverTravelMs(random: () => number = Math.random): number {
  return spanMs(FESTIVE_FLYOVER_MIN_TRAVEL_MS, FESTIVE_FLYOVER_MAX_TRAVEL_MS, random);
}

export function createFestiveFlyoverSchedule(
  now: number,
  firstDelayMs: number = FESTIVE_FLYOVER_FIRST_DELAY_MS,
): FestiveFlyoverSchedule {
  return {
    active: null,
    nextAt: now + Math.max(0, firstDelayMs),
    nextId: 1,
  };
}

export function festiveFlyoverCanStart(schedule: FestiveFlyoverSchedule, now: number): boolean {
  return schedule.active === null && now >= schedule.nextAt;
}

/**
 * Starts at most one flyover. A second call while one is crossing is a no-op.
 */
export function startFestiveFlyover(
  schedule: FestiveFlyoverSchedule,
  now: number,
  random: () => number = Math.random,
): FestiveFlyoverSchedule {
  if (!festiveFlyoverCanStart(schedule, now)) return schedule;
  return {
    ...schedule,
    active: {
      id: schedule.nextId,
      travelMs: festiveFlyoverTravelMs(random),
    },
    nextId: schedule.nextId + 1,
  };
}

/** Clears the active flyover and books the next wait. */
export function finishFestiveFlyover(
  schedule: FestiveFlyoverSchedule,
  now: number,
  random: () => number = Math.random,
): FestiveFlyoverSchedule {
  if (schedule.active === null) return schedule;
  return {
    ...schedule,
    active: null,
    nextAt: now + festiveFlyoverWaitMs(random),
  };
}

/**
 * Incoming calendar year for the New Year sparkle. December looks ahead;
 * January keeps the year that just began. Never hardcodes a year.
 */
export function festiveNewYearNumber(date: Date = new Date()): number {
  const { year, month } = localCalendarDay(date);
  return month === 12 ? year + 1 : year;
}

export function festiveNewYearLabel(date: Date = new Date()): string {
  return String(festiveNewYearNumber(date));
}
