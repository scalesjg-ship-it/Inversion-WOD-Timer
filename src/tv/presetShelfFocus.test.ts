import { describe, expect, it } from 'vitest';

import { railStep, SETUP_RAIL } from './setupRail';
import { backStep } from './timerTransport';
import { focusAfterPresetRemoval, presetShelfLinks } from './presetShelfFocus';

describe('setup and preset focus', () => {
  it('moves Down the setup column onto the next control, then Start', () => {
    const rail = {
      [SETUP_RAIL.first]: 11,
      [SETUP_RAIL.second]: 22,
      [SETUP_RAIL.leadIn]: 90,
    };
    expect(railStep(rail, SETUP_RAIL.first, 'down', 100)).toBe(22);
    expect(railStep(rail, SETUP_RAIL.second, 'down', 100)).toBe(90);
    expect(railStep(rail, SETUP_RAIL.leadIn, 'down', 100)).toBe(100);
  });

  it('enters the preset shelf from the row above and leaves it onto Start', () => {
    expect(presetShelfLinks({ above: 90, start: 100 })).toEqual({ up: 90, down: 100 });
    expect(presetShelfLinks({ above: null, start: 100 })).toEqual({ up: null, down: 100 });
  });

  it('keeps a visible shelf control focused after the focused preset is removed', () => {
    expect(focusAfterPresetRemoval(['b', 'c'], 0)).toBe('b');
    expect(focusAfterPresetRemoval(['a', 'c'], 1)).toBe('c');
    expect(focusAfterPresetRemoval(['a', 'b'], 2)).toBe('b');
    expect(focusAfterPresetRemoval([], 0)).toBe('save');
  });

  it('leaves the timer only after Back is armed, which returns to setup', () => {
    expect(backStep({ running: true, paused: false, confirming: false, leaveArmed: false })).toBe('pause');
    expect(backStep({ running: false, paused: true, confirming: false, leaveArmed: false })).toBe('stay');
    expect(backStep({ running: false, paused: true, confirming: false, leaveArmed: true })).toBe('exit');
    expect(backStep({ running: false, paused: false, confirming: false, leaveArmed: false })).toBe('exit');
  });
});
