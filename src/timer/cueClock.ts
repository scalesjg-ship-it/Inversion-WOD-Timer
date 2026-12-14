import { cuesBetween, elapsedMs, reconcile, start } from './engine';
import type { Cue, CueScheduleOptions, EngineState, EngineStatus } from './types';

/**
 * A tick this far past the last played cue is a suspended JavaScript thread,
 * not a late frame. Playing it would dump every horn from the gap at once.
 */
export const CUE_JUMP_MS = 1500;

export interface CueClockStep {
  next: EngineState;
  cuesToPlay: Cue[];
  lastElapsed: number;
}

function openingCue(status: EngineStatus): boolean {
  switch (status) {
    case 'idle':
    case 'finished':
      return true;
    case 'paused':
    case 'running':
      return false;
    default: {
      const unexpected: never = status;
      return unexpected;
    }
  }
}

/**
 * Bookkeeping for Start and Resume. The clock keeps a paused workout's
 * elapsed time. The time-zero horn plays only when a workout is actually
 * beginning.
 */
export function openCueClock(
  state: EngineState,
  wall: number,
  appActive: boolean,
  options?: CueScheduleOptions,
): CueClockStep {
  const next = start(state, wall);
  const lastElapsed = elapsedMs(next, wall);
  const cuesToPlay =
    appActive && openingCue(state.status) ? cuesBetween(next, -1, 0, options) : [];
  return { next, cuesToPlay, lastElapsed };
}

/** One timer tick: advance the engine and choose the cues that should sound. */
export function stepCueClock(
  state: EngineState,
  lastElapsed: number,
  wall: number,
  appActive: boolean,
  options?: CueScheduleOptions,
): CueClockStep {
  const next = reconcile(state, wall);
  const elapsed = elapsedMs(next, wall);
  const jumped = elapsed - lastElapsed > CUE_JUMP_MS;
  const cuesToPlay =
    appActive && !jumped ? cuesBetween(state, lastElapsed, elapsed, options) : [];
  return { next, cuesToPlay, lastElapsed: elapsed };
}
