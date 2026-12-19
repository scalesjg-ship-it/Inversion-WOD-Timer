import { createInitial, normalizeConfig, reconcile } from './engine';
import { EMPTY_COUNTER, MAX_REPS, MAX_ROUNDS, type RoundCounter } from './roundCounter';
import type { EngineState, EngineStatus, TimerConfig, TimerMode } from './types';

/** Active workout on this device. Cleared when the athlete resets, exits, or dismisses. */
export const ACTIVE_WORKOUT_STORAGE_KEY = 'americana.activeWorkout.v1';
export const ACTIVE_WORKOUT_DOCUMENT_VERSION = 1;
/** Old sessions from a previous day must not reopen as a live workout. */
export const ACTIVE_WORKOUT_MAX_AGE_MS = 12 * 60 * 60 * 1000;

const TIMER_MODES: readonly TimerMode[] = ['forTime', 'amrap', 'emom', 'intervals', 'countdown', 'multi'];
const LIVE_STATUSES: readonly EngineStatus[] = ['running', 'paused', 'finished'];

export interface PersistedActiveWorkout {
  version: typeof ACTIVE_WORKOUT_DOCUMENT_VERSION;
  savedAtMs: number;
  startedAtMs: number;
  label: string;
  config: TimerConfig;
  status: Exclude<EngineStatus, 'idle'>;
  elapsedBeforeRunMs: number;
  runStartedAtMs: number | null;
  completedElapsedMs: number | null;
  rounds: RoundCounter;
}

export interface RestoredActiveWorkout {
  label: string;
  config: TimerConfig;
  engine: EngineState;
  rounds: RoundCounter;
  startedAtMs: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTimerMode(value: unknown): value is TimerMode {
  return typeof value === 'string' && (TIMER_MODES as readonly string[]).includes(value);
}

function isLiveStatus(value: unknown): value is Exclude<EngineStatus, 'idle'> {
  return typeof value === 'string' && (LIVE_STATUSES as readonly string[]).includes(value);
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function readConfig(value: unknown): TimerConfig | null {
  if (!isRecord(value) || !isTimerMode(value.mode)) return null;
  return normalizeConfig(value as unknown as TimerConfig);
}

function readRounds(value: unknown): RoundCounter {
  if (!isRecord(value) || !Array.isArray(value.marks)) return EMPTY_COUNTER;
  const marks: number[] = [];
  for (const mark of value.marks) {
    const at = finiteNumber(mark);
    if (at == null || at < 0) return EMPTY_COUNTER;
    const previous = marks.at(-1);
    marks.push(previous == null ? at : Math.max(at, previous));
    if (marks.length > MAX_ROUNDS) return EMPTY_COUNTER;
  }
  const repsRaw = value.reps;
  const reps =
    repsRaw == null ? null : finiteNumber(repsRaw) == null || (repsRaw as number) <= 0
      ? null
      : Math.min(MAX_REPS, Math.floor(repsRaw as number));
  let tapWallMs: number[] | undefined;
  if (Array.isArray(value.tapWallMs)) {
    const taps: number[] = [];
    for (const tap of value.tapWallMs) {
      const at = finiteNumber(tap);
      if (at == null) {
        taps.length = 0;
        break;
      }
      taps.push(at);
    }
    if (taps.length === marks.length) tapWallMs = taps;
  }
  return tapWallMs ? { marks, reps, tapWallMs } : { marks, reps };
}

export function isLiveWorkoutStatus(status: EngineStatus): status is Exclude<EngineStatus, 'idle'> {
  switch (status) {
    case 'running':
    case 'paused':
    case 'finished':
      return true;
    case 'idle':
      return false;
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

export function workoutStartedAtMs(engine: EngineState, fallbackMs: number): number {
  if (engine.status === 'running' && engine.runStartedAtMs != null) {
    return engine.runStartedAtMs - engine.elapsedBeforeRunMs;
  }
  return fallbackMs;
}

export function captureActiveWorkout(input: {
  label: string;
  engine: EngineState;
  rounds: RoundCounter;
  nowMs: number;
  startedAtMs?: number;
}): PersistedActiveWorkout | null {
  if (!isLiveWorkoutStatus(input.engine.status)) return null;
  const startedAtMs = input.startedAtMs ?? workoutStartedAtMs(input.engine, input.nowMs);
  return {
    version: ACTIVE_WORKOUT_DOCUMENT_VERSION,
    savedAtMs: input.nowMs,
    startedAtMs,
    label: input.label,
    config: input.engine.config,
    status: input.engine.status,
    elapsedBeforeRunMs: input.engine.elapsedBeforeRunMs,
    runStartedAtMs: input.engine.runStartedAtMs,
    completedElapsedMs: input.engine.completedElapsedMs,
    rounds: input.rounds,
  };
}

export function serializeActiveWorkout(document: PersistedActiveWorkout): string {
  return JSON.stringify(document);
}

export function readPersistedActiveWorkout(value: unknown): PersistedActiveWorkout | null {
  if (!isRecord(value)) return null;
  if (value.version !== ACTIVE_WORKOUT_DOCUMENT_VERSION) return null;
  const savedAtMs = finiteNumber(value.savedAtMs);
  const startedAtMs = finiteNumber(value.startedAtMs);
  const elapsedBeforeRunMs = finiteNumber(value.elapsedBeforeRunMs);
  if (savedAtMs == null || startedAtMs == null || elapsedBeforeRunMs == null || elapsedBeforeRunMs < 0) return null;
  if (!isLiveStatus(value.status)) return null;
  const config = readConfig(value.config);
  if (!config) return null;
  const runStartedAtMs = value.runStartedAtMs == null ? null : finiteNumber(value.runStartedAtMs);
  if (value.runStartedAtMs != null && runStartedAtMs == null) return null;
  const completedElapsedMs = value.completedElapsedMs == null ? null : finiteNumber(value.completedElapsedMs);
  if (value.completedElapsedMs != null && completedElapsedMs == null) return null;
  if (value.status === 'running' && runStartedAtMs == null) return null;
  const label = typeof value.label === 'string' ? value.label : '';
  return {
    version: ACTIVE_WORKOUT_DOCUMENT_VERSION,
    savedAtMs,
    startedAtMs,
    label,
    config,
    status: value.status,
    elapsedBeforeRunMs,
    runStartedAtMs,
    completedElapsedMs,
    rounds: readRounds(value.rounds),
  };
}

export function isStaleActiveWorkout(
  document: Pick<PersistedActiveWorkout, 'savedAtMs' | 'startedAtMs'>,
  nowMs: number,
  maxAgeMs = ACTIVE_WORKOUT_MAX_AGE_MS,
): boolean {
  if (nowMs - document.savedAtMs > maxAgeMs) return true;
  if (nowMs - document.startedAtMs > maxAgeMs) return true;
  return false;
}

/**
 * Rebuild the engine from a saved clock and settle it against wall time.
 * A running workout keeps its original `runStartedAtMs`, so elapsed time is
 * the real time since start, including minutes spent in another app.
 */
export function restoreActiveWorkout(value: unknown, nowMs: number): RestoredActiveWorkout | null {
  const document = readPersistedActiveWorkout(value);
  if (!document) return null;
  if (isStaleActiveWorkout(document, nowMs)) return null;

  const initial = createInitial(document.config);
  let engine: EngineState = {
    ...initial,
    status: document.status,
    elapsedBeforeRunMs: document.elapsedBeforeRunMs,
    runStartedAtMs: document.status === 'running' ? document.runStartedAtMs : null,
    completedElapsedMs: document.completedElapsedMs,
  };
  if (engine.status === 'running') engine = reconcile(engine, nowMs);

  return {
    label: document.label,
    config: engine.config,
    engine,
    rounds: document.rounds,
    startedAtMs: document.startedAtMs,
  };
}
