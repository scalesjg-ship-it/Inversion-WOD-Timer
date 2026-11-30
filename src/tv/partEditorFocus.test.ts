import { describe, expect, it } from 'vitest';

import { partEditorExitField } from './partEditorFocus';

describe('part editor focus', () => {
  it('points Down at Save part from the last control, since a part has no lead-in', () => {
    expect(partEditorExitField('forTime')).toBe('cap');
    expect(partEditorExitField('amrap')).toBe('time');
    expect(partEditorExitField('emom')).toBe('rounds');
    expect(partEditorExitField('intervals')).toBe('warning');
    expect(partEditorExitField('multi')).toBeNull();
  });
});
