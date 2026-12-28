import { describe, expect, it } from 'vitest';

import {
  FESTIVE_FLYOVER_FIRST_DELAY_MS,
  FESTIVE_FLYOVER_MAX_TRAVEL_MS,
  FESTIVE_FLYOVER_MAX_WAIT_MS,
  FESTIVE_FLYOVER_MIN_TRAVEL_MS,
  FESTIVE_FLYOVER_MIN_WAIT_MS,
  createFestiveFlyoverSchedule,
  festiveFlyoverCanStart,
  festiveFlyoverTravelMs,
  festiveFlyoverWaitMs,
  festiveNewYearLabel,
  festiveNewYearNumber,
  finishFestiveFlyover,
  startFestiveFlyover,
} from './festiveFlyover';

describe('festive flyover scheduling', () => {
  it('keeps the wait between crossings inside 45 to 90 seconds', () => {
    expect(festiveFlyoverWaitMs(() => 0)).toBe(FESTIVE_FLYOVER_MIN_WAIT_MS);
    expect(festiveFlyoverWaitMs(() => 1)).toBe(FESTIVE_FLYOVER_MAX_WAIT_MS);
    for (let step = 0; step <= 20; step += 1) {
      const wait = festiveFlyoverWaitMs(() => step / 20);
      expect(wait).toBeGreaterThanOrEqual(FESTIVE_FLYOVER_MIN_WAIT_MS);
      expect(wait).toBeLessThanOrEqual(FESTIVE_FLYOVER_MAX_WAIT_MS);
    }
    expect(festiveFlyoverWaitMs(() => Number.NaN)).toBe(FESTIVE_FLYOVER_MIN_WAIT_MS);
  });

  it('keeps each crossing inside 6 to 10 seconds', () => {
    expect(festiveFlyoverTravelMs(() => 0)).toBe(FESTIVE_FLYOVER_MIN_TRAVEL_MS);
    expect(festiveFlyoverTravelMs(() => 1)).toBe(FESTIVE_FLYOVER_MAX_TRAVEL_MS);
    for (let step = 0; step <= 20; step += 1) {
      const travel = festiveFlyoverTravelMs(() => step / 20);
      expect(travel).toBeGreaterThanOrEqual(FESTIVE_FLYOVER_MIN_TRAVEL_MS);
      expect(travel).toBeLessThanOrEqual(FESTIVE_FLYOVER_MAX_TRAVEL_MS);
    }
  });

  it('starts only one flyover at a time and books the next wait after it finishes', () => {
    const startAt = 1_000;
    let schedule = createFestiveFlyoverSchedule(startAt);
    expect(schedule.nextAt).toBe(startAt + FESTIVE_FLYOVER_FIRST_DELAY_MS);
    expect(festiveFlyoverCanStart(schedule, startAt)).toBe(false);

    schedule = startFestiveFlyover(schedule, schedule.nextAt, () => 0);
    expect(schedule.active?.id).toBe(1);
    expect(schedule.active?.travelMs).toBe(FESTIVE_FLYOVER_MIN_TRAVEL_MS);

    const blocked = startFestiveFlyover(schedule, schedule.nextAt + 10, () => 1);
    expect(blocked).toBe(schedule);
    expect(blocked.active?.id).toBe(1);

    const finishedAt = schedule.nextAt + (schedule.active?.travelMs ?? 0);
    schedule = finishFestiveFlyover(schedule, finishedAt, () => 0.5);
    expect(schedule.active).toBeNull();
    expect(schedule.nextAt).toBe(finishedAt + festiveFlyoverWaitMs(() => 0.5));
    expect(festiveFlyoverCanStart(schedule, finishedAt)).toBe(false);
    expect(festiveFlyoverCanStart(schedule, schedule.nextAt)).toBe(true);

    schedule = startFestiveFlyover(schedule, schedule.nextAt, () => 1);
    expect(schedule.active?.id).toBe(2);
    expect(schedule.active?.travelMs).toBe(FESTIVE_FLYOVER_MAX_TRAVEL_MS);
  });

  it('derives the New Year sparkle year from the local date', () => {
    expect(festiveNewYearNumber(new Date(2026, 11, 31))).toBe(2027);
    expect(festiveNewYearLabel(new Date(2026, 11, 31))).toBe('2027');
    expect(festiveNewYearNumber(new Date(2027, 0, 1))).toBe(2027);
    expect(festiveNewYearNumber(new Date(2028, 6, 4))).toBe(2028);
    expect(festiveNewYearLabel(new Date(2029, 11, 20))).toBe('2030');
  });
});
