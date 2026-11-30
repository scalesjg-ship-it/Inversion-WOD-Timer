import { describe, expect, it } from 'vitest';

import { workoutFocusLinks, workoutFocusRows } from './workoutFocus';

const rows = workoutFocusRows({
  partCount: 2,
  countdownPart: null,
  restChoiceCount: 5,
  addChoiceCount: 6,
  canAdd: true,
  leadInChoiceCount: 4,
  includeBack: true,
});

describe('workout builder focus', () => {
  it('leaves disabled Move up, Move down, and Remove out of the focus order', () => {
    const links = workoutFocusLinks(rows);
    expect(links['part-0-up']).toBeUndefined();
    expect(links['part-1-down']).toBeUndefined();
    const alone = workoutFocusLinks(
      workoutFocusRows({
        partCount: 1,
        countdownPart: null,
        restChoiceCount: 5,
        addChoiceCount: 6,
        canAdd: true,
        leadInChoiceCount: 4,
        includeBack: false,
      }),
    );
    expect(alone['part-0-remove']).toBeUndefined();
    expect(alone['part-0-edit']?.right).toBeNull();
  });

  it('walks from Back through the parts to Start, skipping a disabled Move up', () => {
    const links = workoutFocusLinks(rows);
    expect(links['part-0-edit']).toMatchObject({ left: null, right: 'part-0-down', up: 'presets' });
    expect(links['part-0-down']?.left).toBe('part-0-edit');
    expect(links['part-0-down']?.right).toBe('part-0-remove');
    expect(links.back?.down).toBe('presets');
    expect(links.presets?.down).toBe('part-0-edit');
    expect(links['rest-0-0']?.up).toBe('part-0-edit');
    expect(links.start?.up).toBe('lead-0');
    expect(links['lead-0']?.down).toBe('start');
    expect(links['lead-3']?.down).toBe('start');
    expect(links['lead-3']?.right).toBeNull();
  });

  it('drops the add-part chips from the focus order once the list is full', () => {
    const full = workoutFocusLinks(
      workoutFocusRows({
        partCount: 2,
        countdownPart: null,
        restChoiceCount: 2,
        addChoiceCount: 3,
        canAdd: false,
        leadInChoiceCount: 2,
        includeBack: false,
      }),
    );
    expect(full['add-0']).toBeUndefined();
    expect(full['lead-0']?.up).toBe('part-1-edit');
  });
});
