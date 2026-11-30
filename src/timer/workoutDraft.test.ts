import { describe, expect, it } from 'vitest';

import { draftAction } from './workoutDraft';

describe('workout draft across a remount', () => {
  it('keeps the draft when the builder mounts again with the same preset', () => {
    expect(draftAction('', '')).toBe('keep');
    expect(draftAction('preset-1', 'preset-1')).toBe('keep');
  });

  it('loads a deep-linked preset that is not the draft yet', () => {
    expect(draftAction('preset-2', '')).toBe('load');
    expect(draftAction('preset-2', 'preset-1')).toBe('load');
  });
});
