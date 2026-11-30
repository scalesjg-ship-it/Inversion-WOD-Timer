/**
 * Editing a multi-part workout. Every operation returns a normalized config,
 * so the rules (no trailing rest, a cap on a For Time part before the last,
 * at most MAX_PARTS) hold after any edit.
 */

import { defaultPartName, MAX_PARTS, normalizeConfig } from './engine';
import { configFromIntervalPreset, defaultConfig, INTERVAL_PRESETS } from './presets';
import type { PartMode, TimerConfig, WorkoutPart } from './types';

/** Rest put before a newly added part. The coach can change it or set it to none. */
export const DEFAULT_PART_REST_SECONDS = 60;
export const PART_REST_CHOICES = [0, 30, 60, 120, 180] as const;

/** What the "Add part" row offers. Tabata is an Intervals part with its own name. */
export const PART_CHOICES: { id: string; label: string; mode: PartMode }[] = [
  { id: 'forTime', label: 'For Time', mode: 'forTime' },
  { id: 'amrap', label: 'AMRAP', mode: 'amrap' },
  { id: 'emom', label: 'EMOM', mode: 'emom' },
  { id: 'intervals', label: 'Intervals', mode: 'intervals' },
  { id: 'tabata', label: 'Tabata', mode: 'intervals' },
  { id: 'countdown', label: 'Countdown', mode: 'countdown' },
];

function multi(base: TimerConfig, parts: WorkoutPart[]): TimerConfig {
  return normalizeConfig({ ...base, mode: 'multi', parts });
}

function partsOf(config: TimerConfig): WorkoutPart[] {
  return config.mode === 'multi' ? [...(config.parts ?? [])] : [];
}

/** A new part for one of the "Add part" choices. A For Time part starts with a 12:00 cap. */
export function newPart(choiceId: string): WorkoutPart {
  const choice = PART_CHOICES.find((item) => item.id === choiceId) ?? PART_CHOICES[1];
  if (choice?.id === 'tabata') {
    const tabata = INTERVAL_PRESETS.find((preset) => preset.id === 'tabata');
    return {
      name: 'Tabata',
      config: tabata ? configFromIntervalPreset(tabata) : defaultConfig('intervals'),
      restAfterSeconds: 0,
    };
  }
  const mode = choice?.mode ?? 'amrap';
  const config = mode === 'forTime' ? { ...defaultConfig('forTime'), workSeconds: 12 * 60 } : defaultConfig(mode);
  return { name: '', config, restAfterSeconds: 0 };
}

export function canAddPart(config: TimerConfig): boolean {
  return partsOf(config).length < MAX_PARTS;
}

/** Append a part. The part before it gets the default rest unless it already had one. */
export function addPart(config: TimerConfig, part: WorkoutPart): TimerConfig {
  const parts = partsOf(config);
  if (parts.length >= MAX_PARTS) return multi(config, parts);
  const last = parts.at(-1);
  if (last && last.restAfterSeconds === 0) parts[parts.length - 1] = { ...last, restAfterSeconds: DEFAULT_PART_REST_SECONDS };
  return multi(config, [...parts, part]);
}

/** Remove a part. A workout keeps at least one part. */
export function removePart(config: TimerConfig, index: number): TimerConfig {
  const parts = partsOf(config);
  if (parts.length <= 1 || index < 0 || index >= parts.length) return multi(config, parts);
  parts.splice(index, 1);
  return multi(config, parts);
}

/**
 * Move a part up (-1) or down (+1). The rest stays with its position, not the
 * part: the gap after slot 1 is still the gap after slot 1.
 */
export function movePart(config: TimerConfig, index: number, direction: -1 | 1): TimerConfig {
  const parts = partsOf(config);
  const target = index + direction;
  if (index < 0 || index >= parts.length || target < 0 || target >= parts.length) return multi(config, parts);
  const rests = parts.map((part) => part.restAfterSeconds);
  const moved = [...parts];
  const [item] = moved.splice(index, 1);
  if (!item) return multi(config, parts);
  moved.splice(target, 0, item);
  return multi(
    config,
    moved.map((part, slot) => ({ ...part, restAfterSeconds: rests[slot] ?? 0 })),
  );
}

/** Rest after a part. Ignored on the last part, which never rests after itself. */
export function setPartRest(config: TimerConfig, index: number, seconds: number): TimerConfig {
  const parts = partsOf(config);
  const part = parts[index];
  if (!part) return multi(config, parts);
  parts[index] = { ...part, restAfterSeconds: seconds };
  return multi(config, parts);
}

/** Save an edited part. The rest after it is kept. */
export function replacePart(config: TimerConfig, index: number, partConfig: TimerConfig, name: string): TimerConfig {
  const parts = partsOf(config);
  const part = parts[index];
  if (!part) return multi(config, parts);
  parts[index] = { name, config: partConfig, restAfterSeconds: part.restAfterSeconds };
  return multi(config, parts);
}

/**
 * The name to keep after a part is edited. A name the app made up (the plain
 * mode title, or the default name of the settings before the edit) is
 * dropped, so the part is renamed for its new settings: an AMRAP changed from
 * 12 to 15 minutes reads "AMRAP 15:00", not "AMRAP 12:00". A name someone
 * chose, or a preset's name like "Tabata", is kept.
 */
export function editedPartName(previous: WorkoutPart | undefined, label: string, plainTitle: string): string {
  const trimmed = label.trim();
  if (!trimmed || trimmed === plainTitle) return '';
  if (previous && trimmed === defaultPartName(previous.config)) return '';
  return trimmed;
}

export function setWorkoutLeadIn(config: TimerConfig, seconds: number): TimerConfig {
  return multi({ ...config, leadInSeconds: seconds }, partsOf(config));
}
