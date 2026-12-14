import { formatSnapshot, roundLabel } from '../timer/labels';
import type { Phase, TimerConfig, TimerSnapshot } from '../timer/types';

import { canSeek, canStepRound } from './commands';
import {
  ourCapabilities,
  REMOTE_PROTOCOL_VERSION,
  type RemoteEvent as WatchEvent,
  type RemoteEventName as WatchEventName,
  type RemotePhase as WatchPhase,
  type RemotePrimary as WatchPrimary,
  type RemoteState,
  type RemoteState as WatchState,
} from './protocol';

export function watchPhase(phase: Phase): WatchPhase {
  switch (phase) {
    case 'idle':
      return 'idle';
    case 'leadIn':
      return 'getReady';
    case 'work':
      return 'work';
    case 'rest':
      return 'rest';
    case 'finished':
      return 'finished';
    default: {
      const unexpected: never = phase;
      return unexpected;
    }
  }
}

/** Labels the wrist shows. WORK, REST, and GET READY match the phase names on the TV. */
export function watchPhaseText(phase: Phase): string {
  switch (phase) {
    case 'idle':
      return 'READY';
    case 'leadIn':
      return 'GET READY';
    case 'work':
      return 'WORK';
    case 'rest':
      return 'REST';
    case 'finished':
      return 'DONE';
    default: {
      const unexpected: never = phase;
      return unexpected;
    }
  }
}

export function watchPrimary(snapshot: TimerSnapshot): WatchPrimary {
  if (snapshot.running) return 'pause';
  if (snapshot.paused) return 'resume';
  return 'start';
}

export function watchPrimaryTitle(primary: WatchPrimary): string {
  switch (primary) {
    case 'start':
      return 'Start';
    case 'pause':
      return 'Pause';
    case 'resume':
      return 'Resume';
    default: {
      const unexpected: never = primary;
      return unexpected;
    }
  }
}

function clip(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length === 0) return '—';
  return trimmed.length > 80 ? trimmed.slice(0, 80) : trimmed;
}

export function buildWatchState(
  snapshot: TimerSnapshot,
  config: TimerConfig,
  seq: number,
): WatchState {
  const primary = watchPrimary(snapshot);
  return {
    v: REMOTE_PROTOCOL_VERSION,
    type: 'state',
    cap: ourCapabilities(),
    seq,
    phase: watchPhase(snapshot.phase),
    running: snapshot.running,
    paused: snapshot.paused,
    timeText: clip(formatSnapshot(snapshot, config)),
    phaseText: watchPhaseText(snapshot.phase),
    roundText: clip(roundLabel(snapshot, config)),
    round: Math.max(0, snapshot.round),
    totalRounds: Math.max(1, snapshot.totalRounds),
    primary,
    canReset: snapshot.phase !== 'idle',
  };
}

/**
 * One haptic per change. Finishing is its own event so the watch does not
 * also tap for the phase that ended.
 */
export function watchEvents(
  previous: Pick<TimerSnapshot, 'phase' | 'round'> | null,
  next: TimerSnapshot,
  seq: number,
): WatchEvent[] {
  if (!previous) return [];
  let name: WatchEventName | null = null;
  if (next.phase === 'finished' && previous.phase !== 'finished') name = 'finished';
  else if (next.phase !== previous.phase) name = 'phase';
  else if (next.round !== previous.round) name = 'round';
  if (!name) return [];
  return [
    {
      v: 1,
      type: 'event',
      seq,
      name,
      phase: watchPhase(next.phase),
      round: Math.max(0, next.round),
      totalRounds: Math.max(1, next.totalRounds),
    },
  ];
}

export interface RemoteStateExtras {
  /** Phase ink on the TV, #RRGGBB. */
  color?: string;
  label?: string;
  /** False when the TV has no timer open. The phone then offers presets. */
  active: boolean;
  /** `ip:port` where the TV listens on the local network. */
  lan?: string | null;
  /** AMRAP and For Time round counting. Absent for other modes. */
  rounds?: { canCount: boolean; counted: number; reps: number | null; text: string };
  /** Workout elapsed at `wall`. Omitted when the clock has no finite elapsed time. */
  elapsedMs?: number;
  /** This TV's clock as the snapshot was built. */
  wall?: number;
  /** Command id this snapshot answers, so the phone can ignore its own echo. */
  echo?: string;
  /** This build understands absolute timestamps and adopt. */
  sync?: boolean;
  /** Gym name for the phone's TV row. */
  tvName?: string;
}

/**
 * Watch state plus the optional fields a phone uses. The watch decoder ignores
 * the extras, so one state line serves both controllers.
 */
export function buildRemoteState(
  snapshot: TimerSnapshot,
  config: TimerConfig,
  seq: number,
  extras: RemoteStateExtras,
): RemoteState {
  const state: RemoteState = buildWatchState(snapshot, config, seq);
  const clock = { phase: snapshot.phase, running: snapshot.running, paused: snapshot.paused, totalRounds: snapshot.totalRounds };
  state.active = extras.active;
  state.canSeek = extras.active && canSeek(clock);
  state.canStep = extras.active && canStepRound(clock);
  if (extras.color && /^#[0-9a-fA-F]{6}$/.test(extras.color)) state.color = extras.color;
  const label = extras.label?.trim();
  if (label) state.label = label.slice(0, 80);
  if (extras.lan) state.lan = extras.lan;
  if (extras.active && extras.rounds) {
    state.canCount = extras.rounds.canCount;
    state.counted = extras.rounds.counted;
    if (extras.rounds.reps) state.reps = extras.rounds.reps;
    const text = extras.rounds.text.trim();
    if (text) state.countText = text.slice(0, 80);
  }
  if (typeof extras.elapsedMs === 'number' && Number.isFinite(extras.elapsedMs)) {
    const elapsed = Math.max(0, Math.round(extras.elapsedMs));
    if (elapsed <= 24 * 60 * 60 * 1000) state.elapsedMs = elapsed;
  }
  if (typeof extras.wall === 'number' && Number.isInteger(extras.wall) && extras.wall > 0) state.wall = extras.wall;
  if (extras.echo && extras.echo.length > 0 && extras.echo.length <= 64) state.echo = extras.echo;
  if (extras.sync) state.sync = true;
  const tvName = extras.tvName?.trim();
  if (tvName) state.tvName = tvName.slice(0, 40);
  return state;
}
