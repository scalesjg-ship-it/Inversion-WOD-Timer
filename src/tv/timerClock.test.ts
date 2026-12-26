import { describe, expect, it } from 'vitest';

import { fitClock, tvClockChrome, tvSafeBox } from './layout';

describe('TV timer clock size', () => {
  it('keeps Vega and 1080p digits large enough to fill the clock face', () => {
    for (const screen of [
      { width: 960, height: 540 },
      { width: 1920, height: 1080 },
    ]) {
      const chrome = tvClockChrome(screen.height, false);
      const safe = tvSafeBox(true, screen.width, screen.height);
      const clock = fitClock({
        text: '00:05',
        screenWidth: screen.width,
        screenHeight: screen.height - safe.vertical - chrome.name - 16,
        tenFoot: true,
        fillFrame: true,
        horizontalInset: safe.horizontal * 2,
        verticalInset: chrome.phase + 16 + 150,
      });
      expect(clock.fontSize).toBeGreaterThan(chrome.phase * 3);
      expect(clock.fontSize).toBeGreaterThan(screen.height * 0.22);
      expect(clock.lineHeight).toBeLessThanOrEqual(screen.height);
    }
  });
});
