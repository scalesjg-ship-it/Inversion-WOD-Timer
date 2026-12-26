import { describe, expect, it } from 'vitest';

import { lastThreeSeconds, SCREEN_TINT_OPACITY, timerScreenTint } from './screenTint';

describe('timer screen tint', () => {
  it('leaves a normal work round untinted', () => {
    expect(timerScreenTint({ phase: 'work', remainingInPhaseMs: 12_000, paused: false, running: true })).toMatchObject({
      kind: 'none',
      opacity: 0,
    });
  });

  it('tints the last three seconds of work yellow', () => {
    expect(timerScreenTint({ phase: 'work', remainingInPhaseMs: 3000, paused: false, running: true }).kind).toBe('warning');
    expect(timerScreenTint({ phase: 'work', remainingInPhaseMs: 1, paused: false, running: true }).kind).toBe('warning');
    expect(timerScreenTint({ phase: 'work', remainingInPhaseMs: 3001, paused: false, running: true }).kind).toBe('none');
    expect(lastThreeSeconds(0)).toBe(false);
  });

  it('tints rest red until the last three seconds, then yellow', () => {
    expect(timerScreenTint({ phase: 'rest', remainingInPhaseMs: 8000, paused: false, running: true }).kind).toBe('rest');
    expect(timerScreenTint({ phase: 'rest', remainingInPhaseMs: 2500, paused: false, running: true }).kind).toBe('warning');
  });

  it('tints a paused or stopped workout red unless the three-second warning is showing', () => {
    expect(timerScreenTint({ phase: 'work', remainingInPhaseMs: 20_000, paused: true, running: false }).kind).toBe('rest');
    expect(timerScreenTint({ phase: 'work', remainingInPhaseMs: 2000, paused: true, running: false }).kind).toBe('warning');
    expect(timerScreenTint({ phase: 'rest', remainingInPhaseMs: 9000, paused: true, running: false }).kind).toBe('rest');
  });

  it('leaves get-ready, idle, and finished untinted', () => {
    expect(timerScreenTint({ phase: 'leadIn', remainingInPhaseMs: 2000, paused: false, running: true }).kind).toBe('none');
    expect(timerScreenTint({ phase: 'leadIn', remainingInPhaseMs: 2000, paused: true, running: false }).kind).toBe('none');
    expect(timerScreenTint({ phase: 'idle', remainingInPhaseMs: 0, paused: false, running: false }).kind).toBe('none');
    expect(timerScreenTint({ phase: 'finished', remainingInPhaseMs: 0, paused: false, running: false }).kind).toBe('none');
  });

  it('keeps the wash translucent so a background logo stays visible', () => {
    const warning = timerScreenTint({ phase: 'work', remainingInPhaseMs: 2000, paused: false, running: true });
    expect(warning.opacity).toBe(SCREEN_TINT_OPACITY);
    expect(warning.opacity).toBeGreaterThan(0.14);
    expect(warning.opacity).toBeLessThan(0.4);
  });
});
