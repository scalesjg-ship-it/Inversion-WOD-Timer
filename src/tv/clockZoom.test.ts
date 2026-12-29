import { describe, expect, it } from 'vitest';

import { applyClockZoom, displayedClockZoom, CLOCK_ZOOM_DEFAULT, CLOCK_ZOOM_MAX, CLOCK_ZOOM_MIN, clampClockZoom, showsClockZoom, stepClockZoom } from './clockZoom';
import { clockAdvanceRatio, fitClock } from './layout';

describe('TV clock zoom', () => {
  it('clamps zoom to the readable range and steps by a tenth', () => {
    expect(clampClockZoom(undefined)).toBe(CLOCK_ZOOM_DEFAULT);
    expect(clampClockZoom(0.2)).toBe(CLOCK_ZOOM_MIN);
    expect(clampClockZoom(4)).toBe(CLOCK_ZOOM_MAX);
    expect(clampClockZoom(0.84)).toBe(0.8);
    expect(stepClockZoom(1, -1)).toBe(0.9);
    expect(stepClockZoom(CLOCK_ZOOM_MIN, -1)).toBe(CLOCK_ZOOM_MIN);
    expect(stepClockZoom(CLOCK_ZOOM_MAX, 1)).toBe(CLOCK_ZOOM_MAX);
  });

  it('shows zoom only on a started TV clock', () => {
    expect(showsClockZoom(true, 'work', true, false)).toBe(true);
    expect(showsClockZoom(true, 'work', false, true)).toBe(true);
    expect(showsClockZoom(true, 'idle', false, false)).toBe(false);
    expect(showsClockZoom(true, 'finished', false, false)).toBe(false);
    expect(showsClockZoom(false, 'work', true, false)).toBe(false);
  });

  it('shrinks the digits and never lets a zoomed clock clip its budget', () => {
    const fitted = fitClock({
      text: '00:05',
      screenWidth: 960,
      screenHeight: 540,
      tenFoot: true,
      fillFrame: true,
      horizontalInset: 96,
      verticalInset: 180,
    });
    const smaller = applyClockZoom(fitted, 0.7, '00:05', 540 - 180);
    expect(smaller.fontSize).toBeLessThan(fitted.fontSize);
    expect(clockAdvanceRatio('00:05') * smaller.fontSize).toBeLessThanOrEqual(smaller.width + 0.01);
    const larger = applyClockZoom(fitted, CLOCK_ZOOM_MAX, '00:05', 540 - 180);
    expect(larger.lineHeight).toBeLessThanOrEqual(540 - 180 + 1);
    expect(clockAdvanceRatio('00:05') * larger.fontSize).toBeLessThanOrEqual(larger.width + 0.01);
  });
});

describe('live clock zoom', () => {
  it('uses the saved zoom until + or - is tapped', () => {
    expect(displayedClockZoom(null, 0.8)).toBe(0.8);
    expect(displayedClockZoom(null, undefined)).toBe(CLOCK_ZOOM_DEFAULT);
  });

  it('shows the tapped zoom even while the saved zoom is still the old value', () => {
    const saved = 1;
    const afterPlus = stepClockZoom(displayedClockZoom(null, saved), 1);
    expect(displayedClockZoom(afterPlus, saved)).toBe(1.1);
    const afterMinus = stepClockZoom(displayedClockZoom(afterPlus, saved), -1);
    const afterSecondMinus = stepClockZoom(displayedClockZoom(afterMinus, saved), -1);
    expect(displayedClockZoom(afterMinus, saved)).toBe(1);
    expect(displayedClockZoom(afterSecondMinus, saved)).toBe(0.9);
  });

  it('changes the drawn digit size as soon as the zoom changes', () => {
    const fitted = fitClock({
      text: '00:05',
      screenWidth: 960,
      screenHeight: 540,
      tenFoot: true,
      fillFrame: true,
      horizontalInset: 96,
      verticalInset: 180,
    });
    const before = applyClockZoom(fitted, displayedClockZoom(null, 1), '00:05', 540 - 180);
    const after = applyClockZoom(fitted, displayedClockZoom(stepClockZoom(1, -1), 1), '00:05', 540 - 180);
    expect(after.fontSize).toBeLessThan(before.fontSize);
  });
});
