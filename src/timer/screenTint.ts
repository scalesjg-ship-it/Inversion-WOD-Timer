import type { Phase } from './types';

/** Last-three-second warning window. Zero remaining is the transition, not the warning. */
export const PHASE_TINT_WARNING_MS = 3000;

export type ScreenTintKind = 'none' | 'warning' | 'rest';

export interface ScreenTint {
  kind: ScreenTintKind;
  /** Translucent wash. Opacity stays low so a background logo remains visible. */
  color: string;
  opacity: number;
}

export const WARNING_TINT_COLOR = '#F5C451';
export const REST_TINT_COLOR = '#E23B3B';
/** Strong enough to read across a gym, light enough that the logo and digits stay clear. */
export const SCREEN_TINT_OPACITY = 0.28;

export function lastThreeSeconds(remainingInPhaseMs: number): boolean {
  return Number.isFinite(remainingInPhaseMs) && remainingInPhaseMs > 0 && remainingInPhaseMs <= PHASE_TINT_WARNING_MS;
}

/**
 * Background wash for the running clock.
 * The last three seconds of work or rest are yellow, including a rest that is
 * about to become work. Rest and a paused workout are red. Get-ready, idle,
 * and finished stay untinted.
 */
export function timerScreenTint(input: {
  phase: Phase;
  remainingInPhaseMs: number;
  paused: boolean;
  running: boolean;
}): ScreenTint {
  const timed = input.phase === 'work' || input.phase === 'rest';
  if (timed && lastThreeSeconds(input.remainingInPhaseMs)) {
    return { kind: 'warning', color: WARNING_TINT_COLOR, opacity: SCREEN_TINT_OPACITY };
  }
  if (input.phase === 'rest' || (input.paused && input.phase !== 'idle' && input.phase !== 'finished' && input.phase !== 'leadIn')) {
    return { kind: 'rest', color: REST_TINT_COLOR, opacity: SCREEN_TINT_OPACITY };
  }
  return { kind: 'none', color: 'transparent', opacity: 0 };
}
