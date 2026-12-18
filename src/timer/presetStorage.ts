import AsyncStorage from '@react-native-async-storage/async-storage';

import type { TimerConfig, TimerMode } from './types';
import {
  PRESET_QUARANTINE_KEY,
  PRESET_STORAGE_KEY,
  applyDelete,
  applyRename,
  applySave,
  applyUpdate,
  listMode,
  readStoredPresets,
  serializePresetDocument,
  type PresetResult,
  type SavedPreset,
  type StoredPresetRead,
} from './presetStore';

export type { PresetResult, SavedPreset };
export { PRESET_QUARANTINE_KEY, PRESET_STORAGE_KEY, nextPresetName, presetSummary, suggestPresetName } from './presetStore';

const EMPTY_READ: StoredPresetRead = { presets: [], migrated: false, blocked: false, quarantine: [] };

let chain: Promise<void> = Promise.resolve();

/** One save, rename, or delete at a time, so two overlapping edits cannot drop a preset. */
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = chain.then(task, task);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function appendQuarantine(entries: readonly unknown[]): Promise<void> {
  if (entries.length === 0) return;
  const previous = await AsyncStorage.getItem(PRESET_QUARANTINE_KEY);
  let prior: unknown[] = [];
  if (previous) {
    try {
      const parsed: unknown = JSON.parse(previous);
      if (Array.isArray(parsed)) prior = parsed;
      else prior = [parsed];
    } catch {
      prior = [previous];
    }
  }
  await AsyncStorage.setItem(PRESET_QUARANTINE_KEY, JSON.stringify([...prior, ...entries]));
}

async function readRaw(): Promise<StoredPresetRead> {
  let raw: string | null = null;
  try {
    raw = await AsyncStorage.getItem(PRESET_STORAGE_KEY);
    if (raw == null) return EMPTY_READ;
    return readStoredPresets(JSON.parse(raw) as unknown);
  } catch {
    return { presets: [], migrated: false, blocked: raw != null, quarantine: [] };
  }
}

async function commitMigration(read: StoredPresetRead): Promise<void> {
  if (!read.migrated || read.blocked) return;
  try {
    await appendQuarantine(read.quarantine);
    await AsyncStorage.setItem(PRESET_STORAGE_KEY, serializePresetDocument(read.presets));
  } catch {
    // The original document stays until a later read can finish the write.
  }
}

/**
 * Presets stay on this device under `americana.presets.v1`.
 * A legacy array of countdown and round presets is rewritten as `{ version: 2, presets }`.
 * An unknown version is left untouched.
 */
export function loadPresets(): Promise<SavedPreset[]> {
  return enqueue(async () => {
    const read = await readRaw();
    if (read.blocked) return [];
    await commitMigration(read);
    return read.presets;
  });
}

async function writePresets(presets: readonly SavedPreset[]): Promise<void> {
  await AsyncStorage.setItem(PRESET_STORAGE_KEY, serializePresetDocument(presets));
}

export async function listPresets(mode: TimerMode): Promise<SavedPreset[]> {
  return listMode(await loadPresets(), mode);
}

export async function loadPreset(id: string): Promise<SavedPreset | null> {
  if (!id) return null;
  const presets = await loadPresets();
  return presets.find((preset) => preset.id === id) ?? null;
}

async function mutate(
  change: (presets: readonly SavedPreset[]) => { presets: SavedPreset[]; result: PresetResult },
): Promise<PresetResult> {
  return enqueue(async () => {
    const read = await readRaw();
    if (read.blocked) return { ok: false, reason: 'unavailable' };
    const next = change(read.presets);
    if (!next.result.ok) return next.result;
    try {
      await appendQuarantine(read.quarantine);
      await writePresets(next.presets);
    } catch {
      return { ok: false, reason: 'unavailable' };
    }
    return next.result;
  });
}

export function savePreset(input: {
  name: string;
  config: TimerConfig;
  overwrite?: boolean;
  now?: number;
}): Promise<PresetResult> {
  return mutate((presets) => applySave(presets, input));
}

export function renamePreset(id: string, name: string, now = Date.now()): Promise<PresetResult> {
  return mutate((presets) => applyRename(presets, id, name, now));
}

export function updatePreset(id: string, config: TimerConfig, now = Date.now()): Promise<PresetResult> {
  return mutate((presets) => applyUpdate(presets, id, config, now));
}

export function deletePreset(id: string): Promise<void> {
  return enqueue(async () => {
    const read = await readRaw();
    if (read.blocked) throw new Error('Presets could not be read.');
    if (!read.presets.some((preset) => preset.id === id)) return;
    if (read.quarantine.length > 0) await appendQuarantine(read.quarantine);
    await writePresets(applyDelete(read.presets, id));
  });
}
