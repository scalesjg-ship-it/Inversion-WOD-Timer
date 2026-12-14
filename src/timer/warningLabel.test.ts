import { describe, expect, it } from 'vitest';

import { createInitial, normalizeConfig, project, start } from './engine';
import { warningAnnounceSeconds } from './labels';
import { notificationPlan } from './notificationPlan';
import type { TimerConfig } from './types';

function countdownWithTenSecondMark(): TimerConfig {
  return normalizeConfig({
    mode: 'countdown',
    leadInSeconds: 0,
    workSeconds: 90,
    restSeconds: 0,
    rounds: 1,
    warningSeconds: 10,
    warningMarksSeconds: [10],
  });
}

function multiWithTenSecondWarning(): TimerConfig {
  return normalizeConfig({
    mode: 'multi',
    leadInSeconds: 0,
    workSeconds: 0,
    restSeconds: 0,
    rounds: 1,
    warningSeconds: 10,
    parts: [
      {
        name: 'Rounds',
        restAfterSeconds: 0,
        config: normalizeConfig({
          mode: 'intervals',
          leadInSeconds: 0,
          workSeconds: 60,
          restSeconds: 0,
          rounds: 1,
          warningSeconds: 10,
        }),
      },
    ],
  });
}

describe('warning number', () => {
  it('names a countdown 10 second mark on the clock and in the notification', () => {
    const config = countdownWithTenSecondMark();
    expect(config.warningSeconds).toBe(0);
    expect(warningAnnounceSeconds(config)).toBe(10);

    const state = createInitial(config);
    const running = start(state, 0);
    expect(project(running, 80_000).warningActive).toBe(true);
    expect(warningAnnounceSeconds(config, project(running, 80_000).part)).toBe(10);

    const warning = notificationPlan(state, 'Gym').find((item) => item.atElapsedMs === 80_000);
    expect(warning).toMatchObject({ sound: 'warning', title: '10s warning' });
  });

  it('names a multi-part workout from the part that has a 10 second warning', () => {
    const config = multiWithTenSecondWarning();
    expect(config.warningSeconds).toBe(0);
    expect(warningAnnounceSeconds(config, 0)).toBe(10);

    const state = createInitial(config);
    const running = start(state, 0);
    const snapshot = project(running, 50_000);
    expect(snapshot.warningActive).toBe(true);
    expect(snapshot.part).toBe(0);
    expect(warningAnnounceSeconds(config, snapshot.part)).toBe(10);

    const warning = notificationPlan(state, 'Gym').find((item) => item.atElapsedMs === 50_000);
    expect(warning).toMatchObject({ sound: 'warning', title: '10s warning' });
  });
});
