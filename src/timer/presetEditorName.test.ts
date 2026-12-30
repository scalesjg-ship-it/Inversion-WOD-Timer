import { describe, expect, it } from 'vitest';

import { presetEditorName } from './presetEditorName';

describe('TV preset editor name', () => {
  it('uses the keyboard text when the controlled draft has not caught up', () => {
    expect(presetEditorName('AMRAP 10:00', 'Friday AMRAP')).toBe('Friday AMRAP');
  });

  it('keeps a cleared draft blank when the keyboard submits nothing', () => {
    expect(presetEditorName('', '')).toBe('');
    expect(presetEditorName('', null)).toBe('');
  });

  it('keeps the draft when the keyboard does not send text', () => {
    expect(presetEditorName('EMOM 1:00 × 10')).toBe('EMOM 1:00 × 10');
  });
});
