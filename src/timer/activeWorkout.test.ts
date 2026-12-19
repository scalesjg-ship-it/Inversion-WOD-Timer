import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ACTIVE_WORKOUT_MAX_AGE_MS,
  ACTIVE_WORKOUT_STORAGE_KEY,
  captureActiveWorkout,
  isStaleActiveWorkout,
  restoreActiveWorkout,
} from './activeWorkout';
import { clearActiveWorkout, loadActiveWorkout, peekActiveWorkoutDocument, saveActiveWorkout } from './activeWorkoutStorage';
import { createInitial, elapsedMs, normalizeConfig, pause, project, start } from './engine';
import { catchUpForeground } from './foreground';
import { countRound, EMPTY_COUNTER } from './roundCounter';
import type { TimerConfig } from './types';

vi.mock('@react-native-async-storage/async-storage', () => {
  const memory = new Map<string, string>();
  return {
    default: {
      getItem: async (key: string) => memory.get(key) ?? null,
      setItem: async (key: string, value: string) => {
        memory.set(key, value);
      },
      removeItem: async (key: string) => {
        memory.delete(key);
      },
      clear: async () => {
        memory.clear();
      },
    },
  };
});

function amrap(workSeconds = 12 * 60): TimerConfig {
  return normalizeConfig({
    mode: 'amrap',
    leadInSeconds: 0,
    workSeconds,
    restSeconds: 0,
    rounds: 1,
    warningSeconds: 0,
  });
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('active workout persist and restore', () => {
  it('restores exact remaining time after a simulated OS kill and wall-clock jump', async () => {
    const startedAt = 1_000_000;
    const engine = start(createInitial(amrap()), startedAt);
    const document = captureActiveWorkout({
      label: 'AMRAP 12:00',
      engine,
      rounds: EMPTY_COUNTER,
      nowMs: startedAt,
      startedAtMs: startedAt,
    });
    expect(document).not.toBeNull();
    await saveActiveWorkout(document!);

    const relaunchAt = startedAt + 90_000;
    const restored = await loadActiveWorkout(relaunchAt);
    expect(restored).not.toBeNull();
    expect(restored!.engine.status).toBe('running');
    expect(elapsedMs(restored!.engine, relaunchAt)).toBe(90_000);
    const snap = project(restored!.engine, relaunchAt);
    expect(snap.running).toBe(true);
    expect(snap.paused).toBe(false);
    expect(snap.displayMs).toBe(12 * 60_000 - 90_000);
    expect(snap.totalElapsedMs).toBe(90_000);
  });

  it('keeps AMRAP rounds across a relaunch', async () => {
    const startedAt = 5_000;
    const engine = start(createInitial(amrap()), startedAt);
    const first = countRound(EMPTY_COUNTER, 20_000, 'work', 'amrap', startedAt + 20_000);
    const second = countRound(first.counter, 45_000, 'work', 'amrap', startedAt + 45_000);
    expect(second.counted).toBe(true);
    const document = captureActiveWorkout({
      label: 'Fran AMRAP',
      engine,
      rounds: second.counter,
      nowMs: startedAt + 50_000,
      startedAtMs: startedAt,
    });
    await saveActiveWorkout(document!);

    const restored = await loadActiveWorkout(startedAt + 80_000);
    expect(restored!.rounds.marks).toEqual([20_000, 45_000]);
    expect(restored!.label).toBe('Fran AMRAP');
    expect(project(restored!.engine, startedAt + 80_000).displayMs).toBe(12 * 60_000 - 80_000);
  });

  it('restores a paused clock without advancing it', async () => {
    const startedAt = 10_000;
    const running = start(createInitial(amrap()), startedAt);
    const paused = pause(running, startedAt + 30_000);
    const document = captureActiveWorkout({
      label: 'AMRAP',
      engine: paused,
      rounds: EMPTY_COUNTER,
      nowMs: startedAt + 30_000,
      startedAtMs: startedAt,
    });
    await saveActiveWorkout(document!);

    const restored = await loadActiveWorkout(startedAt + 8 * 60_000);
    expect(restored!.engine.status).toBe('paused');
    expect(elapsedMs(restored!.engine, startedAt + 8 * 60_000)).toBe(30_000);
    const snap = project(restored!.engine, startedAt + 8 * 60_000);
    expect(snap.paused).toBe(true);
    expect(snap.running).toBe(false);
    expect(snap.displayMs).toBe(12 * 60_000 - 30_000);
  });

  it('reconciles a workout that finished while the app was closed', async () => {
    const startedAt = 0;
    const engine = start(createInitial(amrap(60)), startedAt);
    const document = captureActiveWorkout({
      label: 'AMRAP 1:00',
      engine,
      rounds: EMPTY_COUNTER,
      nowMs: startedAt,
      startedAtMs: startedAt,
    });
    await saveActiveWorkout(document!);

    const restored = await loadActiveWorkout(90_000);
    expect(restored!.engine.status).toBe('finished');
    const snap = project(restored!.engine, 90_000);
    expect(snap.phase).toBe('finished');
    expect(snap.running).toBe(false);
  });

  it('drops stale persisted sessions older than 12 hours', async () => {
    const startedAt = 0;
    const engine = start(createInitial(amrap()), startedAt);
    const document = captureActiveWorkout({
      label: 'Yesterday',
      engine,
      rounds: EMPTY_COUNTER,
      nowMs: startedAt,
      startedAtMs: startedAt,
    });
    expect(isStaleActiveWorkout(document!, ACTIVE_WORKOUT_MAX_AGE_MS + 1)).toBe(true);
    await saveActiveWorkout(document!);

    expect(await loadActiveWorkout(ACTIVE_WORKOUT_MAX_AGE_MS + 1)).toBeNull();
    expect(await AsyncStorage.getItem(ACTIVE_WORKOUT_STORAGE_KEY)).toBeNull();
  });

  it('does not persist an idle clock', () => {
    expect(
      captureActiveWorkout({
        label: 'AMRAP',
        engine: createInitial(amrap()),
        rounds: EMPTY_COUNTER,
        nowMs: 1,
      }),
    ).toBeNull();
  });

  it('clears persisted state so a reset, exit, or dismiss cannot revive the workout', async () => {
    const startedAt = 100;
    const engine = start(createInitial(amrap()), startedAt);
    const document = captureActiveWorkout({
      label: 'AMRAP',
      engine,
      rounds: EMPTY_COUNTER,
      nowMs: startedAt,
      startedAtMs: startedAt,
    });
    await saveActiveWorkout(document!);
    expect(await peekActiveWorkoutDocument()).not.toBeNull();

    await clearActiveWorkout();
    expect(await peekActiveWorkoutDocument()).toBeNull();
    expect(await loadActiveWorkout(startedAt + 5_000)).toBeNull();
  });

  it('ignores a corrupt saved document', async () => {
    await AsyncStorage.setItem(ACTIVE_WORKOUT_STORAGE_KEY, '{not json');
    expect(await loadActiveWorkout(1)).toBeNull();
    expect(restoreActiveWorkout({ version: 1, status: 'running' }, 1)).toBeNull();
  });
});

describe('foreground catch-up', () => {
  it('refreshes displayed remaining time from wall clock without pausing', () => {
    const startedAt = 50_000;
    const engine = start(createInitial(amrap()), startedAt);
    const staleNow = startedAt + 1_000;
    const stale = project(engine, staleNow);
    expect(stale.displayMs).toBe(12 * 60_000 - 1_000);

    const awakeAt = startedAt + 75_000;
    const caught = catchUpForeground(engine, awakeAt);
    expect(caught.state.status).toBe('running');
    expect(caught.snapshot.running).toBe(true);
    expect(caught.snapshot.paused).toBe(false);
    expect(caught.nowMs).toBe(awakeAt);
    expect(caught.elapsedMs).toBe(75_000);
    expect(caught.snapshot.displayMs).toBe(12 * 60_000 - 75_000);
    expect(caught.snapshot.displayMs).not.toBe(stale.displayMs);
  });

  it('settles a clock that expired while backgrounded, still without pausing first', () => {
    const engine = start(createInitial(amrap(30)), 0);
    const caught = catchUpForeground(engine, 45_000);
    expect(caught.state.status).toBe('finished');
    expect(caught.snapshot.phase).toBe('finished');
    expect(caught.snapshot.paused).toBe(false);
    expect(caught.snapshot.running).toBe(false);
  });

  it('leaves a paused workout paused at the same elapsed time', () => {
    const running = start(createInitial(amrap()), 0);
    const paused = pause(running, 12_000);
    const caught = catchUpForeground(paused, 90_000);
    expect(caught.state.status).toBe('paused');
    expect(caught.snapshot.paused).toBe(true);
    expect(caught.elapsedMs).toBe(12_000);
    expect(caught.snapshot.displayMs).toBe(12 * 60_000 - 12_000);
  });
});
