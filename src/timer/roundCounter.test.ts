import { describe, expect, it } from 'vitest';

import { mapRemoteCommand } from '../remote/commands';
import { buildRemoteState } from '../remote/face';
import { decodeMessage, encodeMessage } from '../remote/protocol';
import { remoteRoundControls } from '../remote/phone/view';
import { mapRemoteEvent, type RemoteContext } from '../tv/remoteMap';

import { complete, configForPart, createInitial, normalizeConfig, pause, project, start } from './engine';
import { activeMode } from './labels';
import { defaultConfig } from './presets';
import {
  EMPTY_COUNTER,
  MAX_REPS,
  ROUND_TAP_GAP_MS,
  canCount,
  countRound,
  countsRounds,
  showsSplits,
  liveRoundLine,
  recentSplits,
  roundHeadline,
  setReps,
  splits,
  summarize,
  undoRound,
  workoutMs,
  trimCounterTo,
  shouldResetRounds,
  type RoundCounter,
} from './roundCounter';
import type { TimerConfig } from './types';

function tapAll(marks: number[], mode: 'amrap' | 'forTime' = 'forTime'): RoundCounter {
  let counter = EMPTY_COUNTER;
  for (const at of marks) counter = countRound(counter, at, 'work', mode).counter;
  return counter;
}

describe('counting rounds', () => {
  it('counts only AMRAP and For Time, once the work has begun', () => {
    expect(countsRounds('amrap')).toBe(true);
    expect(countsRounds('forTime')).toBe(true);
    expect(countsRounds('intervals')).toBe(false);
    expect(countsRounds('emom')).toBe(false);
    expect(countsRounds('countdown')).toBe(false);
    expect(canCount('idle', 'amrap')).toBe(false);
    expect(canCount('leadIn', 'amrap')).toBe(false);
    expect(canCount('work', 'amrap')).toBe(true);
    expect(canCount('finished', 'forTime')).toBe(true);
    expect(countRound(EMPTY_COUNTER, 5000, 'leadIn', 'amrap')).toEqual({ counter: EMPTY_COUNTER, counted: false, reason: 'not-counting' });
    expect(countRound(EMPTY_COUNTER, 5000, 'work', 'intervals').counted).toBe(false);
  });

  it('counts every tap and folds only a finger bounce into the previous round', () => {
    let counter = countRound(EMPTY_COUNTER, 60_000, 'work', 'amrap', 10_000).counter;
    const bounce = countRound(counter, 60_000 + ROUND_TAP_GAP_MS - 1, 'work', 'amrap', 10_000 + ROUND_TAP_GAP_MS - 1);
    expect(bounce).toMatchObject({ counted: false, reason: 'too-soon' });
    const next = countRound(counter, 60_000 + 400, 'work', 'amrap', 10_400);
    expect(next.counted).toBe(true);
    expect(next.counter.marks).toEqual([60_000, 60_400]);
  });

  it('undoes the last round, and does nothing with none', () => {
    const counter = tapAll([90_000, 185_000, 270_000]);
    expect(undoRound(counter).marks).toEqual([90_000, 185_000]);
    expect(undoRound(undoRound(undoRound(counter))).marks).toEqual([]);
    expect(undoRound(EMPTY_COUNTER)).toBe(EMPTY_COUNTER);
    // After an undo the next tap is measured from the round before.
    const redo = countRound(undoRound(counter), 280_000, 'work', 'forTime').counter;
    expect(splits(redo.marks)).toEqual([90_000, 95_000, 95_000]);
  });

  it('keeps reps for the partial round, clears them on the next full round, and clamps them', () => {
    let counter = setReps(tapAll([60_000], 'amrap'), 12);
    expect(counter.reps).toBe(12);
    expect(setReps(counter, 0).reps).toBeNull();
    expect(setReps(counter, 5000).reps).toBe(MAX_REPS);
    expect(setReps(counter, 7.8).reps).toBe(7);
    counter = countRound(counter, 120_000, 'work', 'amrap').counter;
    expect(counter.reps).toBeNull();
    expect(undoRound(setReps(counter, 3)).reps).toBe(3);
  });
});

describe('splits math', () => {
  it('measures the first round from the start and the rest mark to mark', () => {
    expect(splits([])).toEqual([]);
    expect(splits([95_000])).toEqual([95_000]);
    expect(splits([95_000, 187_500, 300_000])).toEqual([95_000, 92_500, 112_500]);
  });

  it('summarizes rounds, reps, fastest, slowest, and the time after the last round', () => {
    const counter = setReps(tapAll([95_000, 187_500, 300_000, 390_000]), 8);
    const summary = summarize(counter, 431_000);
    expect(summary.headline).toBe('4 rounds + 8 reps');
    expect(summary.splits.map((split) => split.text)).toEqual(['01:35', '01:32', '01:52', '01:30']);
    expect(summary.fastest).toMatchObject({ round: 4, ms: 90_000 });
    expect(summary.slowest).toMatchObject({ round: 3, ms: 112_500 });
    expect(summary.tail).toEqual({ ms: 41_000, text: '00:41' });
  });

  it('gives a tie to the earlier round and needs two rounds to rank', () => {
    const tie = summarize(tapAll([60_000, 120_000, 180_000]), 180_000);
    expect(tie.fastest?.round).toBe(1);
    expect(tie.slowest?.round).toBe(1);
    expect(tie.tail).toBeNull();
    const one = summarize(tapAll([60_000]), 61_000);
    expect(one.fastest).toBeNull();
    expect(one.slowest).toBeNull();
    expect(summarize(EMPTY_COUNTER, 600_000).headline).toBe('No rounds counted');
  });

  it('words the headline for one, many, and reps only', () => {
    expect(roundHeadline(1, null)).toBe('1 round');
    expect(roundHeadline(5, 1)).toBe('5 rounds + 1 rep');
    expect(roundHeadline(0, 14)).toBe('14 reps');
  });

  it('shows the live line and the latest splits', () => {
    const counter = tapAll([95_000, 187_500, 300_000, 390_000]);
    expect(liveRoundLine(counter, 402_000, 'forTime')).toBe('Round 5 · 00:12');
    expect(liveRoundLine(counter, 402_000, 'amrap')).toBe('4 rounds');
    expect(liveRoundLine(tapAll([60_000], 'amrap'), 70_000, 'amrap')).toBe('1 round');
    expect(recentSplits(counter, 2)).toEqual([
      { round: 3, text: '01:52' },
      { round: 4, text: '01:30' },
    ]);
  });
});

describe('pause behavior on the real clock', () => {
  const forTime: TimerConfig = { mode: 'forTime', leadInSeconds: 10, workSeconds: 0, restSeconds: 0, rounds: 1, warningSeconds: 0 };
  const t0 = 1_700_000_000_000;

  it('measures from the end of the lead-in and leaves paused time out of every split', () => {
    let engine = start(createInitial(forTime), t0);
    // Lead-in: a tap does not count.
    let snap = project(engine, t0 + 5_000);
    expect(countRound(EMPTY_COUNTER, workoutMs(snap, forTime), snap.phase, 'forTime').counted).toBe(false);

    // Round 1 ends 90 s into the work.
    snap = project(engine, t0 + 10_000 + 90_000);
    let counter = countRound(EMPTY_COUNTER, workoutMs(snap, forTime), snap.phase, 'forTime').counter;
    expect(counter.marks).toEqual([90_000]);

    // A 5-minute pause in the middle of round 2.
    engine = pause(engine, t0 + 10_000 + 120_000);
    snap = project(engine, t0 + 10_000 + 420_000);
    expect(snap.paused).toBe(true);
    expect(workoutMs(snap, forTime)).toBe(120_000);
    engine = start(engine, t0 + 10_000 + 420_000);

    // Round 2 ends 60 s of clock time later, 6 minutes of wall time later.
    snap = project(engine, t0 + 10_000 + 450_000);
    counter = countRound(counter, workoutMs(snap, forTime), snap.phase, 'forTime').counter;
    expect(splits(counter.marks)).toEqual([90_000, 60_000]);
  });

  it('counts a round ended at the moment of a pause, but not twice while paused', () => {
    let engine = start(createInitial({ ...forTime, leadInSeconds: 0 }), t0);
    engine = pause(engine, t0 + 75_000);
    const snap = project(engine, t0 + 200_000);
    const first = countRound(EMPTY_COUNTER, workoutMs(snap, { leadInSeconds: 0 }), snap.phase, 'forTime');
    expect(first.counter.marks).toEqual([75_000]);
    // Without a wall clock the workout time is frozen, so the second tap is the same instant.
    const again = countRound(first.counter, workoutMs(snap, { leadInSeconds: 0 }), snap.phase, 'forTime');
    expect(again.counted).toBe(false);
  });

  it('counts another paused or finished round once the bounce window has passed', () => {
    const wall = 5_000_000;
    const first = countRound(EMPTY_COUNTER, 75_000, 'work', 'forTime', wall);
    const bumped = countRound(first.counter, 75_000, 'work', 'forTime', wall + ROUND_TAP_GAP_MS - 1);
    expect(bumped).toMatchObject({ counted: false, reason: 'too-soon' });
    const second = countRound(first.counter, 75_000, 'finished', 'amrap', wall + ROUND_TAP_GAP_MS);
    expect(second.counted).toBe(true);
    expect(second.counter.marks).toEqual([75_000, 75_000]);
    expect(undoRound(second.counter).tapWallMs).toEqual([wall]);
    // A zero split is the frozen clock, not a round to rank.
    expect(summarize(second.counter, 75_000).fastest).toBeNull();
    expect(summarize(second.counter, 75_000).rounds).toBe(2);
  });

  it('measures a For Time part from when that part started', () => {
    const config = normalizeConfig({
      mode: 'multi',
      leadInSeconds: 10,
      workSeconds: 0,
      restSeconds: 0,
      rounds: 1,
      warningSeconds: 0,
      parts: [
        { name: '', config: defaultConfig('amrap'), restAfterSeconds: 60 },
        { name: 'Chipper', config: { ...defaultConfig('forTime'), workSeconds: 5 * 60 }, restAfterSeconds: 0 },
      ],
    });
    const state = start(createInitial(config), 0);
    const amrap = project(state, 20_000);
    expect(activeMode(amrap, config)).toBe('amrap');
    expect(countsRounds(activeMode(amrap, config))).toBe(true);
    expect(showsSplits(activeMode(amrap, config))).toBe(false);
    const partStart = 10_000 + 12 * 60_000 + 60_000;
    const forTime = project(state, partStart + 42_000);
    expect(activeMode(forTime, config)).toBe('forTime');
    expect(countsRounds(activeMode(forTime, config))).toBe(true);
    expect(showsSplits('forTime')).toBe(true);
    expect(workoutMs(forTime, config)).toBe(42_000);
    expect(forTime.betweenParts).not.toBe(true);
    const finished = project(complete(state, partStart + 90_000), partStart + 90_000);
    expect(finished.phase).toBe('finished');
    expect(activeMode(finished, config)).toBe('multi');
    expect(countsRounds(configForPart(config, finished.part).mode)).toBe(true);
  });

  it('takes a late tap at the finish time and summarizes against it', () => {
    let engine = start(createInitial({ ...forTime, leadInSeconds: 0 }), t0);
    let counter = countRound(EMPTY_COUNTER, 100_000, 'work', 'forTime').counter;
    engine = complete(engine, t0 + 205_000);
    const snap = project(engine, t0 + 999_000);
    expect(snap.phase).toBe('finished');
    expect(workoutMs(snap, { leadInSeconds: 0 })).toBe(205_000);
    counter = countRound(counter, workoutMs(snap, { leadInSeconds: 0 }), snap.phase, 'forTime').counter;
    const summary = summarize(counter, workoutMs(snap, { leadInSeconds: 0 }));
    expect(summary.splits.map((split) => split.ms)).toEqual([100_000, 105_000]);
    expect(summary.tail).toBeNull();
  });
});

describe('TV remote and phone remote', () => {
  const tv: RemoteContext = { mode: 'amrap', controlsVisible: true, confirmOpen: false, stableControls: true, running: true, countsRounds: true };

  it('counts with Up and undoes with Down on a TV, never with a swipe', () => {
    expect(mapRemoteEvent('up', tv)).toEqual({ type: 'countRound' });
    expect(mapRemoteEvent('down', tv)).toEqual({ type: 'undoRound' });
    expect(mapRemoteEvent('swipeUp', tv)).toEqual({ type: 'ignore' });
    expect(mapRemoteEvent('swipeDown', tv)).toEqual({ type: 'ignore' });
    // Select, long-press reset, and the reset confirm keep their jobs.
    expect(mapRemoteEvent('longSelect', tv)).toEqual({ type: 'confirmReset' });
    expect(mapRemoteEvent('up', { ...tv, confirmOpen: true })).toEqual({ type: 'ignore' });
    // Other modes and the browser preview keep Up and Down as before.
    expect(mapRemoteEvent('up', { ...tv, countsRounds: false })).toEqual({ type: 'ignore' });
    expect(mapRemoteEvent('up', { ...tv, stableControls: false, controlsVisible: false })).toEqual({ type: 'showControls' });
  });

  it('carries counting over the shared protocol', () => {
    const line = encodeMessage({ v: 1, type: 'command', id: 'r1', name: 'setReps', reps: 12 });
    expect(decodeMessage(line)).toEqual({ v: 1, type: 'command', id: 'r1', name: 'setReps', reps: 12 });
    expect(decodeMessage(JSON.stringify({ v: 1, type: 'command', id: 'r2', name: 'setReps', reps: -1 }))).toBeNull();
    expect(mapRemoteCommand('countRound', { phase: 'work', running: true, paused: false })).toBe('countRound');
    expect(mapRemoteCommand('undoRound', { phase: 'idle', running: false, paused: false })).toBe('ignore');
  });

  it('sends the count to the phone and turns it into buttons', () => {
    const snapshot = project(start(createInitial({ mode: 'amrap', leadInSeconds: 0, workSeconds: 600, restSeconds: 0, rounds: 1, warningSeconds: 0 }), 0), 200_000);
    const config: TimerConfig = { mode: 'amrap', leadInSeconds: 0, workSeconds: 600, restSeconds: 0, rounds: 1, warningSeconds: 0 };
    const state = buildRemoteState(snapshot, config, 3, {
      active: true,
      rounds: { canCount: true, counted: 3, reps: null, text: '3 rounds' },
    });
    const decoded = decodeMessage(encodeMessage(state));
    expect(decoded).toMatchObject({ canCount: true, counted: 3, countText: '3 rounds' });
    if (decoded?.type !== 'state') throw new Error('not a state');
    expect(remoteRoundControls(decoded, true)).toMatchObject({ visible: true, canCount: true, canUndo: true, counted: 3, finished: false });
    expect(remoteRoundControls(decoded, false)).toMatchObject({ canCount: false, canUndo: false });
    expect(remoteRoundControls({ ...decoded, canCount: undefined }, true).visible).toBe(false);
  });
});

describe('seeking with counted rounds', () => {
  it('keeps rounds up to the new time and drops later ones', () => {
    const counter = { marks: [1_000, 2_000, 3_500], reps: 4, tapWallMs: [10, 20, 30] };
    expect(trimCounterTo(counter, 2_000)).toEqual({ marks: [1_000, 2_000], reps: null, tapWallMs: [10, 20] });
    expect(trimCounterTo(counter, 3_500)).toBe(counter);
    expect(trimCounterTo(counter, 4_000)).toBe(counter);
  });

  it('clears the count for Go again and reset, not for a seek off the finish', () => {
    expect(shouldResetRounds('start', 'finished')).toBe(true);
    expect(shouldResetRounds('reset', 'work')).toBe(true);
    expect(shouldResetRounds('seek', 'finished')).toBe(false);
    expect(shouldResetRounds('resume', 'work')).toBe(false);
    expect(shouldResetRounds('start', 'idle')).toBe(false);
  });
});
