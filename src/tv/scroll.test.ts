import { describe, expect, it } from 'vitest';

import { scrollOffsetForFocus } from './scroll';

describe('scroll into focus', () => {
  it('leaves the offset alone when the row is already on screen', () => {
    expect(scrollOffsetForFocus(40, 80, 400, 0)).toBe(0);
  });

  it('scrolls up to a row above the viewport and down to one below it', () => {
    expect(scrollOffsetForFocus(20, 80, 400, 100)).toBe(20);
    expect(scrollOffsetForFocus(500, 100, 400, 0)).toBe(200);
  });

  it('does not scroll when the viewport is unknown', () => {
    expect(scrollOffsetForFocus(500, 100, 0, 40)).toBe(40);
  });

  it('keeps a margin around the focused row', () => {
    expect(scrollOffsetForFocus(0, 64, 400, 0, 24)).toBe(0);
    expect(scrollOffsetForFocus(8, 64, 400, 80, 24)).toBe(0);
    const down = scrollOffsetForFocus(640, 64, 420, 0, 24);
    expect(640 - down).toBeGreaterThanOrEqual(24);
    expect(640 + 64 - down).toBeLessThanOrEqual(420 - 24);
  });

  it('does not treat a section-local y as the bottom of the settings pane', () => {
    const viewport = 420;
    const realTop = 640;
    const row = 64;
    const shown = scrollOffsetForFocus(realTop, row, viewport, 0, 24);
    expect(realTop + row).toBeLessThanOrEqual(shown + viewport - 24);
    // onLayout inside the Placement block reports a small y. Scrolling there
    // pulls the pane back up and leaves the real row below the viewport.
    const localTop = 36;
    const hidden = scrollOffsetForFocus(localTop, row, viewport, 180, 0);
    expect(hidden).toBe(localTop);
    expect(realTop).toBeGreaterThan(hidden + viewport);
  });
});