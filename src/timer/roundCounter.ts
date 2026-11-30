/**
 * Tap-to-count rounds for AMRAP and For Time.
 *
 * Each tap records the workout clock at that moment: engine time since the
 * lead-in ended. Engine time stops while the clock is paused, so a pause never
 * inflates a split. Everything stays in memory for the current timer session.
 */

import { formatCountUp } from './format';
import type { Phase, TimerConfig, TimerMode, TimerSnapshot } from './types';

/** Two taps closer than this on the workout clock are one round (a double tap). */
export const MIN_ROUND_GAP_MS = 1000;
/** Reps entered for the last, unfinished round. */
export const MAX_REPS = 999;
export const MAX_ROUNDS = 500;

export interface RoundCounter {
  /** Workout-clock ms at each completed round, ascending. */
  marks: number[];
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

/** Workout clock: engine time after the lead-in. Paused time is not in engine time. */
export function workoutMs(snapshot: Pick<TimerSnapshot, 'totalElapsedMs'>, config: Pick<TimerConfig, 'leadInSeconds'>): number {
  const lead = Math.max(0, config.leadInSeconds) * 1000;
  const total = Number.isFinite(snapshot.totalElapsedMs) ? snapshot.totalElapsedMs : 0;
  return Math.max(0, total - lead);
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

export function countRound(counter: RoundCounter, atMs: number, phase: Phase, mode: TimerMode): CountResult {
  if (!canCount(phase, mode)) return { counter, counted: false, reason: 'not-counting' };
  if (counter.marks.length >= MAX_ROUNDS) return { counter, counted: false, reason: 'full' };
  const at = Math.max(0, Math.round(atMs));
  const last = counter.marks.at(-1);
  if (last !== undefined && at - last < MIN_ROUND_GAP_MS) return { counter, counted: false, reason: 'too-soon' };
  // A new full round means the reps belonged to the round that just finished.
  return { counter: { marks: [...counter.marks, at], reps: null }, counted: true };
}

export function undoRound(counter: RoundCounter): RoundCounter {
  if (counter.marks.length === 0) return counter;
  return { marks: counter.marks.slice(0, -1), reps: counter.reps };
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
  if (list.length >= 2) {
    for (const item of list) {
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
