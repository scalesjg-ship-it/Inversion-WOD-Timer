/**
 * Tap-to-count rounds for AMRAP and For Time.
 *
 * Each tap records the workout clock at that moment: engine time since the
 * lead-in ended. Engine time stops while the clock is paused, so a pause never
 * inflates a split. The active workout persist keeps the tally across a relaunch.
 */

import { buildSegments } from './engine';
import { formatCountUp } from './format';
import type { Phase, TimerConfig, TimerMode, TimerSnapshot } from './types';

/**
 * Two taps closer than this are one finger bounce, not two rounds.
 * It is wall-clock time when the caller supplies it, so a paused or finished
 * clock — whose workout time does not move — can still count another round
 * once the bounce has passed. The mark itself stays on the workout clock.
 */
export const ROUND_TAP_GAP_MS = 280;
/** A finish tail shorter than this is not shown as time after the last round. */
export const MIN_ROUND_GAP_MS = 1000;
/** Reps entered for the last, unfinished round. */
export const MAX_REPS = 999;
export const MAX_ROUNDS = 500;

export interface RoundCounter {
  /** Workout-clock ms at each completed round, non-decreasing. */
  marks: number[];
  /** Wall-clock ms of each tap, parallel to `marks`, when the caller supplied one. */
  tapWallMs?: number[];
  /** Reps past the last full round, when someone entered them. */
  reps: number | null;
}

export const EMPTY_COUNTER: RoundCounter = { marks: [], reps: null };

export function countsRounds(mode: TimerMode): boolean {
  return mode === 'amrap' || mode === 'forTime';
}

/** For Time shows splits. AMRAP is about how many, so it shows the count. */
export function showsSplits(mode: TimerMode): boolean {
  return mode === 'forTime';
}

/**
 * Workout clock for the round that is being counted.
 * A single timer measures from the end of the lead-in. A multi-part workout
 * measures from the start of the current part, so an earlier part does not
 * inflate the first split. Paused time is not in engine time.
 */
export function workoutMs(
  snapshot: Pick<TimerSnapshot, 'totalElapsedMs'> & Partial<Pick<TimerSnapshot, 'part'>>,
  config: Pick<TimerConfig, 'leadInSeconds'> & Partial<Pick<TimerConfig, 'mode' | 'parts'>>,
): number {
  const total = Number.isFinite(snapshot.totalElapsedMs) ? snapshot.totalElapsedMs : 0;
  if (config.mode === 'multi') {
    return Math.max(0, total - partOriginMs({ ...config, mode: 'multi', leadInSeconds: config.leadInSeconds }, snapshot.part ?? 0));
  }
  const lead = Math.max(0, config.leadInSeconds) * 1000;
  return Math.max(0, total - lead);
}

function partOriginMs(config: Pick<TimerConfig, 'mode' | 'parts' | 'leadInSeconds'>, part: number): number {
  let cursor = 0;
  for (const segment of buildSegments(config as TimerConfig)) {
    if (segment.part === part && segment.between !== true) return cursor;
    if (!Number.isFinite(segment.durationMs)) return cursor;
    cursor += segment.durationMs;
  }
  return cursor;
}

/**
 * A round can be counted once the work has begun: running, paused (the round
 * ended at the moment the clock stopped), or finished (a late tap for the last
 * round). Not before the start or during the lead-in.
 */
export function canCount(phase: Phase, mode: TimerMode): boolean {
  if (!countsRounds(mode)) return false;
  return phase === 'work' || phase === 'rest' || phase === 'finished';
}

export type CountResult = { counter: RoundCounter; counted: boolean; reason?: 'not-counting' | 'too-soon' | 'full' };

export function countRound(
  counter: RoundCounter,
  atMs: number,
  phase: Phase,
  mode: TimerMode,
  wallMs?: number,
): CountResult {
  if (!canCount(phase, mode)) return { counter, counted: false, reason: 'not-counting' };
  if (counter.marks.length >= MAX_ROUNDS) return { counter, counted: false, reason: 'full' };
  const at = Math.max(0, Math.round(atMs));
  const wall = wallMs != null && Number.isFinite(wallMs) ? Math.round(wallMs) : null;
  if (wall != null) {
    const lastWall = counter.tapWallMs?.at(-1);
    if (lastWall != null && wall - lastWall < ROUND_TAP_GAP_MS) {
      return { counter, counted: false, reason: 'too-soon' };
    }
  } else {
    const lastMark = counter.marks.at(-1);
    if (lastMark !== undefined && at - lastMark < ROUND_TAP_GAP_MS) {
      return { counter, counted: false, reason: 'too-soon' };
    }
  }
  const lastMark = counter.marks.at(-1);
  // A paused or finished clock reports the same workout time for every tap.
  // Keep the mark there instead of inventing time; the split for that round is 0.
  const mark = lastMark == null ? at : Math.max(at, lastMark);
  const tapWallMs = wall == null ? counter.tapWallMs : [...(counter.tapWallMs ?? []), wall];
  // A new full round means the reps belonged to the round that just finished.
  return { counter: { marks: [...counter.marks, mark], reps: null, tapWallMs }, counted: true };
}

export function undoRound(counter: RoundCounter): RoundCounter {
  if (counter.marks.length === 0) return counter;
  const tapWallMs = counter.tapWallMs == null ? undefined : counter.tapWallMs.slice(0, -1);
  return { marks: counter.marks.slice(0, -1), reps: counter.reps, tapWallMs };
}

export type RoundResetAction = 'start' | 'resume' | 'reset' | 'seek';

/** Reset is a new attempt. Start from the finish is Go again. A seek is not. */
export function shouldResetRounds(action: RoundResetAction, phase: Phase): boolean {
  switch (action) {
    case 'reset':
      return true;
    case 'start':
      return phase === 'finished';
    case 'resume':
    case 'seek':
      return false;
    default: {
      const unexpected: never = action;
      return unexpected;
    }
  }
}

/** Drop rounds logged after the clock was moved backward. Earlier rounds stay. */
export function trimCounterTo(counter: RoundCounter, atMs: number): RoundCounter {
  const at = Number.isFinite(atMs) ? Math.max(0, Math.round(atMs)) : 0;
  const end = counter.marks.findIndex((mark) => mark > at);
  if (end < 0) return counter;
  return {
    marks: counter.marks.slice(0, end),
    reps: null,
    tapWallMs: counter.tapWallMs == null ? undefined : counter.tapWallMs.slice(0, end),
  };
}

export function setReps(counter: RoundCounter, reps: number | null): RoundCounter {
  if (reps === null || !Number.isFinite(reps) || reps <= 0) return { ...counter, reps: null };
  return { ...counter, reps: Math.min(MAX_REPS, Math.floor(reps)) };
}

/** Time for each completed round: first from the start, then mark to mark. */
export function splits(marks: readonly number[]): number[] {
  return marks.map((mark, index) => mark - (index === 0 ? 0 : (marks[index - 1] ?? 0)));
}

export interface RoundSummary {
  rounds: number;
  reps: number | null;
  /** "5 rounds + 12 reps", "1 round", "No rounds counted". */
  headline: string;
  splits: { round: number; ms: number; text: string }[];
  fastest: { round: number; ms: number; text: string } | null;
  slowest: { round: number; ms: number; text: string } | null;
  /** Time after the last counted round, up to the finish. Not a round, so not ranked. */
  tail: { ms: number; text: string } | null;
}

export function roundHeadline(rounds: number, reps: number | null): string {
  const roundText = rounds === 1 ? '1 round' : `${rounds} rounds`;
  if (reps && reps > 0) {
    const repText = reps === 1 ? '1 rep' : `${reps} reps`;
    return rounds > 0 ? `${roundText} + ${repText}` : repText;
  }
  return rounds > 0 ? roundText : 'No rounds counted';
}

/**
 * Fastest and slowest need two rounds to mean anything. A tie goes to the
 * earlier round.
 */
export function summarize(counter: RoundCounter, finishedAtMs: number | null): RoundSummary {
  const list = splits(counter.marks).map((ms, index) => ({ round: index + 1, ms, text: formatCountUp(ms) }));
  let fastest: RoundSummary['fastest'] = null;
  let slowest: RoundSummary['slowest'] = null;
  // A round logged while the clock was already stopped shares the previous
  // mark, so its split is 0. That is not a time to rank.
  const ranked = list.filter((item) => item.ms > 0);
  if (ranked.length >= 2) {
    for (const item of ranked) {
      if (!fastest || item.ms < fastest.ms) fastest = item;
      if (!slowest || item.ms > slowest.ms) slowest = item;
    }
  }
  const last = counter.marks.at(-1) ?? 0;
  const tailMs = finishedAtMs === null ? 0 : finishedAtMs - last;
  return {
    rounds: counter.marks.length,
    reps: counter.reps,
    headline: roundHeadline(counter.marks.length, counter.reps),
    splits: list,
    fastest,
    slowest,
    tail: tailMs >= MIN_ROUND_GAP_MS ? { ms: tailMs, text: formatCountUp(tailMs) } : null,
  };
}

/** The live line under the clock: "Round 4 · 1:12" while counting splits, or "3 rounds". */
export function liveRoundLine(counter: RoundCounter, nowMs: number, mode: TimerMode): string {
  const done = counter.marks.length;
  if (!showsSplits(mode)) return done === 1 ? '1 round' : `${done} rounds`;
  const current = nowMs - (counter.marks.at(-1) ?? 0);
  return `Round ${done + 1} · ${formatCountUp(current)}`;
}

/** The latest splits, newest last, for the strip under a For Time clock. */
export function recentSplits(counter: RoundCounter, count: number): { round: number; text: string }[] {
  const all = splits(counter.marks).map((ms, index) => ({ round: index + 1, text: formatCountUp(ms) }));
  return all.slice(Math.max(0, all.length - count));
}
