import { describe, expect, it } from 'vitest';

import { holdsTvScreenAwake } from './keepAwake';

describe('TV keep-awake', () => {
  it('holds the screen on every television screen while the app is in front', () => {
    expect(holdsTvScreenAwake(true, 'active')).toBe(true);
    expect(holdsTvScreenAwake(true, 'background')).toBe(false);
    expect(holdsTvScreenAwake(false, 'active')).toBe(false);
  });
});
