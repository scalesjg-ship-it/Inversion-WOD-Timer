import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  ACTIVE_WORKOUT_STORAGE_KEY,
  readPersistedActiveWorkout,
  restoreActiveWorkout,
  serializeActiveWorkout,
  type PersistedActiveWorkout,
  type RestoredActiveWorkout,
} from './activeWorkout';

export { ACTIVE_WORKOUT_STORAGE_KEY };

/**
 * Writes are serialized and tagged with a generation so a late save cannot
 * revive a workout the athlete already reset or left.
 */
let generation = 0;
let writeChain: Promise<void> = Promise.resolve();

function enqueue(task: () => Promise<void>): Promise<void> {
  const run = writeChain.then(task, task);
  writeChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function loadActiveWorkout(nowMs = Date.now()): Promise<RestoredActiveWorkout | null> {
  let parsed: unknown;
  try {
    const raw = await AsyncStorage.getItem(ACTIVE_WORKOUT_STORAGE_KEY);
    if (raw == null) return null;
    parsed = JSON.parse(raw);
  } catch {
    await clearActiveWorkout();
    return null;
  }
  const restored = restoreActiveWorkout(parsed, nowMs);
  if (!restored) {
    await clearActiveWorkout();
    return null;
  }
  return restored;
}

export async function saveActiveWorkout(document: PersistedActiveWorkout): Promise<void> {
  const token = generation;
  const payload = serializeActiveWorkout(document);
  await enqueue(async () => {
    if (token !== generation) return;
    await AsyncStorage.setItem(ACTIVE_WORKOUT_STORAGE_KEY, payload);
    if (token !== generation) await AsyncStorage.removeItem(ACTIVE_WORKOUT_STORAGE_KEY);
  });
}

export async function clearActiveWorkout(): Promise<void> {
  generation += 1;
  await enqueue(async () => {
    await AsyncStorage.removeItem(ACTIVE_WORKOUT_STORAGE_KEY);
  });
}

export async function peekActiveWorkoutDocument(): Promise<PersistedActiveWorkout | null> {
  try {
    const raw = await AsyncStorage.getItem(ACTIVE_WORKOUT_STORAGE_KEY);
    if (raw == null) return null;
    return readPersistedActiveWorkout(JSON.parse(raw));
  } catch {
    return null;
  }
}
