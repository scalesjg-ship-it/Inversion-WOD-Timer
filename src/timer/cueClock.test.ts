import { describe, expect, it } from 'vitest';

import { openCueClock, stepCueClock } from './cueClock';
import { createInitial, cuesBetween, elapsedMs, normalizeConfig, pause, reconcile } from './engine';
import type { TimerConfig } from './types';

const THREE_TWENTY_MS = 3 * 60_000 + 20_000;

function intervals(): TimerConfig {
  return normalizeConfig({
    mode: 'intervals',
    leadInSeconds: 10,
    workSeconds: 5 * 60,
    restSeconds: 60,
    rounds: 3,
    warningSeconds: 10,
  });
}

describe('cue clock', () => {
  it('plays the time-zero cue on a fresh start', () => {
    const wall = 5_000;
    const step = openCueClock(createInitial(intervals()), wall, true);
    expect(step.lastElapsed).toBe(0);
    expect(elapsedMs(step.next, wall)).toBe(0);
    expect(step.next.status).toBe('running');
    expect(step.cuesToPlay).toEqual(cuesBetween(step.next, -1, 0));
    expect(step.cuesToPlay.length).toBeGreaterThan(0);
  });

  it('stays quiet when the app is not active at the start', () => {
    const step = openCueClock(createInitial(intervals()), 5_000, false);
    expect(step.cuesToPlay).toEqual([]);
    expect(step.lastElapsed).toBe(0);
  });

  it('resume at 3:20 of an intervals workout returns no cues before 3:20', () => {
    const wall = 1_000;
    const started = openCueClock(createInitial(intervals()), wall, true);
    const paused = pause(started.next, wall + THREE_TWENTY_MS);
    expect(elapsedMs(paused, wall + THREE_TWENTY_MS)).toBe(THREE_TWENTY_MS);
    const before = cuesBetween(paused, -1, THREE_TWENTY_MS);
    expect(before.length).toBeGreaterThan(1);

    const resumeWall = wall + THREE_TWENTY_MS + 5_000;
    const resumed = openCueClock(paused, resumeWall, true);
    expect(resumed.lastElapsed).toBe(THREE_TWENTY_MS);
    expect(resumed.cuesToPlay).toEqual([]);

    const ticked = stepCueClock(resumed.next, resumed.lastElapsed, resumeWall + 80, true);
    expect(ticked.cuesToPlay).toEqual(cuesBetween(resumed.next, THREE_TWENTY_MS, THREE_TWENTY_MS + 80));
  });

  it('plays the time-zero cue again when a finished workout starts over', () => {
    const config = normalizeConfig({
      mode: 'intervals',
      leadInSeconds: 0,
      workSeconds: 4,
      restSeconds: 0,
      rounds: 1,
      warningSeconds: 0,
    });
    const running = openCueClock(createInitial(config), 0, true).next;
    const finished = reconcile(running, 4_000);
    expect(finished.status).toBe('finished');

    const again = openCueClock(finished, 10_000, true);
    expect(elapsedMs(again.next, 10_000)).toBe(0);
    expect(again.lastElapsed).toBe(0);
    expect(again.cuesToPlay).toEqual(cuesBetween(again.next, -1, 0));
    expect(again.cuesToPlay).toContainEqual({ type: 'phase', phase: 'work', round: 1 });
  });

  it('skips playback when the clock jumps more than 1.5 seconds', () => {
    const running = openCueClock(createInitial(intervals()), 0, true).next;
    const jumped = stepCueClock(running, 0, 10_000, true);
    expect(cuesBetween(running, 0, 10_000).length).toBeGreaterThan(0);
    expect(jumped.cuesToPlay).toEqual([]);
    expect(jumped.lastElapsed).toBe(10_000);

    const caughtUp = stepCueClock(jumped.next, jumped.lastElapsed, 10_080, true);
    expect(caughtUp.cuesToPlay).toEqual(cuesBetween(jumped.next, 10_000, 10_080));
  });

  it('does not play cues while the app is inactive, and does not replay them later', () => {
    const running = openCueClock(createInitial(intervals()), 0, true).next;
    const hidden = stepCueClock(running, 0, 80, false);
    expect(hidden.cuesToPlay).toEqual([]);
    expect(hidden.lastElapsed).toBe(80);
    const shown = stepCueClock(hidden.next, hidden.lastElapsed, 160, true);
    expect(shown.cuesToPlay).toEqual(cuesBetween(hidden.next, 80, 160));
  });
});
