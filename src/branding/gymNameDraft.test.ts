import { describe, expect, it } from 'vitest';

import { committedGymName, gymNameDraftToSave } from './gymNameDraft';

describe('TV gym name draft', () => {
  it('saves a typed name and restores the previous name when the draft is blank', () => {
    expect(committedGymName('  ADG  ', 'Your Gym')).toBe('ADG');
    expect(committedGymName('   ', 'ADG')).toBe('ADG');
    expect(committedGymName('Northside Boxing Club Extra Name That Is Far Too Long For The Limit 123', 'ADG').length).toBe(48);
  });

  it('leaves a cleared field empty while editing instead of restoring the saved name', () => {
    expect(gymNameDraftToSave('')).toBeNull();
    expect(gymNameDraftToSave('   ')).toBeNull();
    expect(gymNameDraftToSave('  aAa  ')).toBe('aAa');
  });

});
