import { elapsedMs, project, reconcile } from './engine';
import type { EngineState, TimerSnapshot } from './types';

export interface ForegroundCatchUp {
  state: EngineState;
  nowMs: number;
  elapsedMs: number;
  snapshot: TimerSnapshot;
}

/**
 * Coming back to the foreground does not pause the workout. The clock is
 * derived from wall time, so the display has to jump to `nowMs` immediately
 * and a finished clock has to settle even if JavaScript was suspended.
 */
export function catchUpForeground(state: EngineState, nowMs: number): ForegroundCatchUp {
  const next = reconcile(state, nowMs);
  return {
    state: next,
    nowMs,
    elapsedMs: elapsedMs(next, nowMs),
    snapshot: project(next, nowMs),
  };
}
