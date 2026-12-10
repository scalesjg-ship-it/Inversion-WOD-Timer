import { describe, expect, it } from 'vitest';

import { adoptClock, createInitial, project, start } from '../timer/engine';
import type { TimerConfig } from '../timer/types';

import {
  adoptElapsed,
  applyClockCommand,
  bestOffset,
  commandInstant,
  emptySession,
  foreignClockChange,
  noteOffsetSample,
  ntpOffset,
  sessionFromLead,
  toTvClock,
} from './clock';

const config: TimerConfig = {
  mode: 'countdown',
  leadInSeconds: 0,
  workSeconds: 60,
  restSeconds: 0,
  rounds: 1,
  warningSeconds: 0,
};

describe('clock offset', () => {
  it('measures TV minus phone the way NTP does, and drops a broken round trip', () => {
    const tight = ntpOffset({ t0: 2_000, t1: 6_000, t2: 6_020, t3: 2_080 });
    expect(tight).toEqual({ offsetMs: 3970, rttMs: 60 });
    expect(ntpOffset({ t0: 1_000, t1: 5_000, t2: 5_050, t3: 1_010 })).toBeNull();
  });

  it('keeps the tighter sample so a slow packet cannot pull the clocks apart', () => {
    const wide = ntpOffset({ t0: 1_000, t1: 5_000, t2: 5_050, t3: 1_200 });
    const tight = ntpOffset({ t0: 2_000, t1: 6_000, t2: 6_020, t3: 2_080 });
    expect(wide?.rttMs).toBe(150);
    expect(tight?.rttMs).toBeLessThanOrEqual(100);
    const noted = noteOffsetSample(wide ? [wide] : [], { t0: 2_000, t1: 6_000, t2: 6_020, t3: 2_080 });
    expect(noted.offsetMs).toBe(Math.round(tight?.offsetMs ?? 0));
    expect(bestOffset([wide!, tight!])).toBe(Math.round(tight!.offsetMs));
    const phoneAt = 1_700_000_000_000;
    const lead = toTvClock(phoneAt, 1_000);
    const other = toTvClock(phoneAt, 1_040);
    expect(other - lead).toBe(40);
    expect(lead - 1_000).toBe(other - 1_040);
  });

  it('uses a close timestamp and ignores one that is seconds off', () => {
    expect(commandInstant(5_050, 5_000)).toBe(5_050);
    expect(commandInstant(15_000, 5_000)).toBe(5_000);
    expect(commandInstant(undefined, 5_000)).toBe(5_000);
  });
});

describe('phone session', () => {
  it('pauses at the elapsed time since start, not at zero', () => {
    const started = applyClockCommand(emptySession(1_000), 'start', 1_000);
    const paused = applyClockCommand(started, 'pause', 5_000);
    expect(paused).toMatchObject({ running: false, paused: true, elapsedMs: 4_000, anchorAt: 5_000 });
    expect(foreignClockChange(paused, { running: true, paused: false, elapsedMs: 4_100, wall: 5_100 }, 0, 5_100)).toBe(true);
    expect(foreignClockChange(started, { running: true, paused: false, elapsedMs: 4_100, wall: 5_100 }, 0, 5_100)).toBe(false);
  });

  it('copies a lead snapshot onto the phone clock', () => {
    const session = sessionFromLead({ running: true, paused: false, elapsedMs: 2_500, wall: 10_000 }, 4_000, 9_000, 'builtin:boxing');
    expect(session).toMatchObject({ anchorAt: 6_000, elapsedMs: 2_500, running: true, presetId: 'builtin:boxing' });
    expect(adoptElapsed(0, 1_000, 1_400, true)).toBe(400);
    expect(adoptElapsed(2_500, 1_000, 1_400, false)).toBe(2_500);
  });
});

describe('adopt on a TV', () => {
  it('puts a late TV on the same elapsed time as the one that started earlier', () => {
    const early = start(createInitial(config), 1_000);
    let late = start(createInitial(config), 1_300);
    const now = 2_000;
    expect(project(early, now).totalElapsedMs).toBe(1_000);
    expect(project(late, now).totalElapsedMs).toBe(700);
    late = adoptClock(late, project(early, now).totalElapsedMs, true, now);
    expect(project(late, now).totalElapsedMs).toBe(project(early, now).totalElapsedMs);
    expect(project(late, 2_500).totalElapsedMs).toBe(project(early, 2_500).totalElapsedMs);
    expect(Math.abs(project(late, 2_500).totalElapsedMs - project(early, 2_500).totalElapsedMs)).toBeLessThan(100);
  });
});
