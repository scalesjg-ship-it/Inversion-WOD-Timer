import { INTERVAL_PRESETS, configFromIntervalPreset } from '../timer/presets';
import { presetSummary, type SavedPreset } from '../timer/presetStore';
import type { TimerConfig } from '../timer/types';

import type { RemotePresetItem } from './protocol';

const BUILT_IN = 'builtin:';
const SAVED = 'saved:';

/**
 * What a phone can start on the TV: the one-tap interval presets that ship
 * with the app (Tabata and the fight rounds), then the presets saved on this TV.
 */
export function remotePresetItems(saved: readonly SavedPreset[]): RemotePresetItem[] {
  const builtIn = INTERVAL_PRESETS.map((preset) => ({
    id: `${BUILT_IN}${preset.id}`,
    name: preset.name,
    detail: presetSummary(configFromIntervalPreset(preset)),
  }));
  const mine = [...saved]
    .sort((left, right) => right.updatedAt - left.updatedAt)
    .map((preset) => ({ id: `${SAVED}${preset.id}`, name: preset.name, detail: presetSummary(preset.config) }));
  return [...builtIn, ...mine];
}

/** The timer a preset id names, or null when it is gone (deleted on the TV since the list was sent). */
export function resolveRemotePreset(
  id: string,
  saved: readonly SavedPreset[],
): { config: TimerConfig; label: string } | null {
  if (id.startsWith(BUILT_IN)) {
    const preset = INTERVAL_PRESETS.find((item) => `${BUILT_IN}${item.id}` === id);
    return preset ? { config: configFromIntervalPreset(preset), label: preset.name } : null;
  }
  if (id.startsWith(SAVED)) {
    const preset = saved.find((item) => `${SAVED}${item.id}` === id);
    return preset ? { config: preset.config, label: preset.name } : null;
  }
  return null;
}
