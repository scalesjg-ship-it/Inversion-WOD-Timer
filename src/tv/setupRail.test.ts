import { describe, expect, it } from 'vitest';

import { railStep } from './setupRail';

describe('setup left column', () => {
  const rail = { 10: 1, 20: 2, 90: 9 };

  it('walks Down the left column and then to Start', () => {
    expect(railStep(rail, 10, 'down', 100)).toBe(2);
    expect(railStep(rail, 20, 'down', 100)).toBe(9);
    expect(railStep(rail, 90, 'down', 100)).toBe(100);
  });

  it('walks Up to the previous left control and stops at the top', () => {
    expect(railStep(rail, 90, 'up', 100)).toBe(2);
    expect(railStep(rail, 20, 'up', 100)).toBe(1);
    expect(railStep(rail, 10, 'up', 100)).toBeNull();
  });

  it('skips a row that has not reported a tag yet', () => {
    expect(railStep({ 10: 1, 20: null, 90: 9 }, 10, 'down', 100)).toBe(9);
    expect(railStep({ 10: null }, 10, 'down', 100)).toBeNull();
  });
});
