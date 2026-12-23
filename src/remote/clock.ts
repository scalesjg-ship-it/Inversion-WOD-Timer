/**
 * Shared clock for one phone driving several TVs.
 *
 * The phone session is the source of truth. A command records when it happened
 * on the phone's clock and how far the workout had run. Each TV applies that
 * instant on its own clock, after the phone adds the offset measured from
 * round-trip pings (the same shape as NTP). TVs that already share an offset
 * under about 100 ms of round trip stay within about 100 ms of each other,
 * because each one schedules the same moment rather than starting when the
 * packet happens to arrive.
 *
 * `offsetMs` is TV clock minus phone clock. Adding it to a phone timestamp
 * produces the TV's clock.
 */

import type { RemoteCommandName } from './protocol';

/** Ignore a timestamp further than this from the TV's own clock. */
export const CLOCK_SKEW_MS = 2_000;
/** A round trip tighter than this is the one we keep when we have a choice. */
export const CLOCK_TIGHT_RTT_MS = 200;
/** Samples wider than this are noise, not a clock. */
export const CLOCK_MAX_RTT_MS = 5_000;
/** How far a lead TV's elapsed can sit from the session before it counts as a seek. */
export const SEEK_ADOPT_MS = 8_000;
export const OFFSET_SAMPLE_LIMIT = 8;
const DAY_MS = 24 * 60 * 60 * 1000;
const SEEK_STEP_MS = 10_000;

export interface NtpSample {
  /** Phone clock when the ping left. */
  t0: number;
  /** TV clock when the ping arrived. */
  t1: number;
  /** TV clock when the pong left. */
  t2: number;
  /** Phone clock when the pong arrived. */
  t3: number;
}

export interface OffsetSample {
  offsetMs: number;
  rttMs: number;
}

/** TV clock minus phone clock, and the round trip. Null when the sample is nonsense. */
export function ntpOffset(sample: NtpSample): OffsetSample | null {
  const { t0, t1, t2, t3 } = sample;
  if (![t0, t1, t2, t3].every((value) => typeof value === 'number' && Number.isFinite(value))) return null;
  const rtt = t3 - t0 - (t2 - t1);
  if (rtt < 0 || rtt > CLOCK_MAX_RTT_MS) return null;
  const offset = (t1 - t0 + (t2 - t3)) / 2;
  if (Math.abs(offset) > DAY_MS) return null;
  return { offsetMs: offset, rttMs: rtt };
}

/**
 * The offset to use. A sample under {@link CLOCK_TIGHT_RTT_MS} beats a wider
 * one, so a slow relay packet cannot drag the gym clocks apart.
 */
export function bestOffset(samples: readonly OffsetSample[]): number | null {
  const tight = samples.filter((sample) => sample.rttMs <= CLOCK_TIGHT_RTT_MS);
  const pool = tight.length > 0 ? tight : samples.filter((sample) => sample.rttMs <= CLOCK_MAX_RTT_MS);
  if (pool.length === 0) return null;
  let best = pool[0];
  if (!best) return null;
  for (const sample of pool) {
    if (sample.rttMs < best.rttMs) best = sample;
  }
  return Math.round(best.offsetMs);
}

export function noteOffsetSample(samples: readonly OffsetSample[], sample: NtpSample): { samples: OffsetSample[]; offsetMs: number | null } {
  const measured = ntpOffset(sample);
  if (!measured) return { samples: [...samples], offsetMs: bestOffset(samples) };
  const next = [...samples, measured].slice(-OFFSET_SAMPLE_LIMIT);
  return { samples: next, offsetMs: bestOffset(next) };
}

/** Phone timestamp → TV clock. */
export function toTvClock(phoneAt: number, offsetMs: number): number {
  return Math.round(phoneAt + offsetMs);
}

/**
 * Instant to run a live command on the TV. `at` is already on the TV's clock.
 * A wild value (bad offset, delayed packet) falls back to the TV's own time
 * so an old or confused command cannot throw the workout.
 */
export function commandInstant(at: number | undefined, now: number): number {
  if (at == null || !Number.isInteger(at)) return now;
  if (Math.abs(at - now) > CLOCK_SKEW_MS) return now;
  return at;
}

/** Workout time at `now`, given the elapsed time frozen at `anchorAt`. */
export function adoptElapsed(anchorElapsed: number, anchorAt: number, now: number, running: boolean): number {
  const base = Math.max(0, anchorElapsed);
  if (!running) return base;
  return base + Math.max(0, now - anchorAt);
}

export interface ClockSession {
  /** Phone clock when `elapsedMs` was true. */
  anchorAt: number;
  elapsedMs: number;
  running: boolean;
  paused: boolean;
  presetId: string | null;
}

export function emptySession(now: number): ClockSession {
  return { anchorAt: now, elapsedMs: 0, running: false, paused: false, presetId: null };
}

export function sessionElapsed(session: ClockSession, now: number): number {
  if (!session.running) return session.elapsedMs;
  return session.elapsedMs + Math.max(0, now - session.anchorAt);
}

export interface LeadClock {
  elapsedMs?: number;
  wall?: number;
  running: boolean;
  paused: boolean;
}

/** Copy a TV snapshot into the phone session. `wall` is the TV clock of that snapshot. */
export function sessionFromLead(state: LeadClock, offsetMs: number, now: number, presetId: string | null): ClockSession {
  const phoneAt = state.wall != null ? state.wall - offsetMs : now;
  return {
    anchorAt: Math.round(phoneAt),
    elapsedMs: state.elapsedMs != null ? Math.max(0, state.elapsedMs) : 0,
    running: state.running,
    paused: state.paused,
    presetId,
  };
}

/**
 * True when a TV report is a new clock action (watch, or the buttons on that
 * TV), not the session ticking forward. Flag changes are start, pause, resume,
 * and reset. A large elapsed jump with the same flags is a seek or a round step.
 */
export function foreignClockChange(session: ClockSession, state: LeadClock, offsetMs: number, now: number): boolean {
  if (state.running !== session.running || state.paused !== session.paused) return true;
  if (state.elapsedMs == null) return false;
  const at = state.wall != null ? state.wall - offsetMs : now;
  return Math.abs(sessionElapsed(session, at) - state.elapsedMs) >= SEEK_ADOPT_MS;
}

/** Fold one coach command into the session. Round steps wait for the TV's elapsed report. */
export function applyClockCommand(session: ClockSession, name: RemoteCommandName, now: number, presetId?: string): ClockSession {
  const elapsed = sessionElapsed(session, now);
  switch (name) {
    case 'start':
      return { ...session, anchorAt: now, elapsedMs: 0, running: true, paused: false };
    case 'resume':
      return { ...session, anchorAt: now, elapsedMs: elapsed, running: true, paused: false };
    case 'pause':
      return { ...session, anchorAt: now, elapsedMs: elapsed, running: false, paused: true };
    case 'reset':
      return { ...session, anchorAt: now, elapsedMs: 0, running: false, paused: false };
    case 'seekBack':
      return { ...session, anchorAt: now, elapsedMs: Math.max(0, elapsed - SEEK_STEP_MS) };
    case 'seekForward':
      return { ...session, anchorAt: now, elapsedMs: elapsed + SEEK_STEP_MS };
    case 'preset':
      return { anchorAt: now, elapsedMs: 0, running: false, paused: false, presetId: presetId ?? session.presetId };
    case 'previousRound':
    case 'nextRound':
    case 'countRound':
    case 'undoRound':
    case 'setReps':
    case 'sync':
    case 'adopt':
    case 'setBrand':
    case 'logoBegin':
    case 'logoChunk':
    case 'logoEnd':
      return session;
    default: {
      const unexpected: never = name;
      return unexpected;
    }
  }
}
