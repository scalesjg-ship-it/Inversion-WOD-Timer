import { useSyncExternalStore } from 'react';

import { defaultConfig } from './presets';
import type { TimerConfig } from './types';

/**
 * The multi-part workout being built. The builder screen and the part editor
 * (the setup screen opened for one part) share it, so editing a part and
 * coming back keeps the rest of the workout. It is not saved: a named preset
 * is how a workout is kept.
 */
interface Draft {
  config: TimerConfig;
  /** The saved preset this draft came from, for Update. Empty when new. */
  presetId: string;
  /** What the clock says this workout is called. */
  name: string;
}

let draft: Draft = { config: defaultConfig('multi'), presetId: '', name: 'Multi-part' };
const listeners = new Set<() => void>();

export function getWorkoutDraft(): Draft {
  return draft;
}

export function setWorkoutDraft(next: Partial<Draft>): void {
  draft = { ...draft, ...next };
  for (const listener of listeners) listener();
}

export function resetWorkoutDraft(): void {
  setWorkoutDraft({ config: defaultConfig('multi'), presetId: '', name: 'Multi-part' });
}

/**
 * What the builder does when it mounts.
 * A fresh open resets or loads before navigation, so the screen itself keeps
 * the draft. Returning from the part editor remounts this screen with the
 * same preset id and must not reload over the edit. A deep link whose preset
 * is not the draft yet still loads.
 */
export function draftAction(paramPresetId: string, draftPresetId: string): 'load' | 'keep' {
  if (paramPresetId.length === 0) return 'keep';
  return paramPresetId === draftPresetId ? 'keep' : 'load';
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useWorkoutDraft(): Draft {
  return useSyncExternalStore(subscribe, getWorkoutDraft, getWorkoutDraft);
}
