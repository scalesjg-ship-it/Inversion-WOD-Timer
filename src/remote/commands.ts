import type { Phase } from '../timer/types';

import type { RemoteCommandName } from './protocol';

/**
 * What a remote command does to the running clock.
 * Every action calls the same timer function as the TV remote, so a phone,
 * a watch, and the Siri Remote cannot disagree about what Pause means.
 *
 * `preset`, `sync`, and `adopt` are not clock actions. The hub handles them
 * before the timer screen sees anything. `adopt` moves the clock to a shared
 * elapsed time; the phone sends it when a TV reconnects.
 */
export type RemoteClockAction =
  | 'start'
  | 'pause'
  | 'resume'
  | 'reset'
  | 'seekBack'
  | 'seekForward'
  | 'previousRound'
  | 'nextRound'
  | 'countRound'
  | 'undoRound'
  | 'ignore';

export interface RemoteClock {
  phase: Phase;
  running: boolean;
  paused: boolean;
  /** Rounds in the open timer. Missing means one. */
  totalRounds?: number;
}

export function canSeek(clock: RemoteClock): boolean {
  return clock.phase !== 'idle';
}

export function canStepRound(clock: RemoteClock): boolean {
  return clock.phase !== 'idle' && (clock.totalRounds ?? 1) > 1;
}

export function mapRemoteCommand(name: RemoteCommandName, clock: RemoteClock): RemoteClockAction {
  switch (name) {
    case 'start':
      if (clock.running || clock.paused) return 'ignore';
      if (clock.phase === 'idle' || clock.phase === 'finished') return 'start';
      return 'ignore';
    case 'pause':
      return clock.running ? 'pause' : 'ignore';
    case 'resume':
      return clock.paused && !clock.running ? 'resume' : 'ignore';
    case 'reset':
      return clock.phase === 'idle' ? 'ignore' : 'reset';
    case 'seekBack':
    case 'seekForward':
      return canSeek(clock) ? name : 'ignore';
    case 'previousRound':
    case 'nextRound':
      return canStepRound(clock) ? name : 'ignore';
    case 'countRound':
    case 'undoRound':
      // The timer screen decides, from the mode and phase, whether a round counts.
      return clock.phase === 'idle' ? 'ignore' : name;
    case 'preset':
    case 'sync':
    case 'setReps':
    case 'adopt':
    case 'setBrand':
    case 'logoBegin':
    case 'logoChunk':
    case 'logoEnd':
      return 'ignore';
    default: {
      const unexpected: never = name;
      return unexpected;
    }
  }
}

/**
 * The phone's primary button. It mirrors the TV's Pause/Resume/Start so a
 * coach never sends Start to a clock that is already going.
 */
export function primaryCommand(clock: Pick<RemoteClock, 'running' | 'paused'>): 'start' | 'pause' | 'resume' {
  if (clock.running) return 'pause';
  if (clock.paused) return 'resume';
  return 'start';
}
