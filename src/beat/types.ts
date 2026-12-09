/** How the ring is drawn. The clock digits stay the same size in every style. */
export const BEAT_RING_STYLES = ['pulse', 'equalizer', 'glow'] as const;
export type BeatRingStyle = (typeof BEAT_RING_STYLES)[number];

export const BEAT_RING_STYLE_LABELS: Record<BeatRingStyle, string> = {
  pulse: 'Pulse ring',
  equalizer: 'Equalizer',
  glow: 'Glow',
};

export const BEAT_SENSITIVITY_MIN = 0;
export const BEAT_SENSITIVITY_MAX = 100;
export const BEAT_SENSITIVITY_DEFAULT = 50;
export const BEAT_SENSITIVITY_STEP = 10;

/** 0 means no manual tempo. Otherwise a gym-music range. */
export const BEAT_BPM_MIN = 40;
export const BEAT_BPM_MAX = 220;
export const BEAT_BPM_STEP = 5;

export const BEAT_RING_HELP = 'Pulses around the clock to the music playing in the gym';

export function isBeatRingStyle(value: unknown): value is BeatRingStyle {
  return typeof value === 'string' && (BEAT_RING_STYLES as readonly string[]).includes(value);
}

export function clampSensitivity(value: number): number {
  if (!Number.isFinite(value)) return BEAT_SENSITIVITY_DEFAULT;
  return Math.min(BEAT_SENSITIVITY_MAX, Math.max(BEAT_SENSITIVITY_MIN, Math.round(value)));
}

export function stepSensitivity(value: number, direction: -1 | 1): number {
  return clampSensitivity(value + direction * BEAT_SENSITIVITY_STEP);
}

/** Fold a typed or tapped tempo into the stored range. 0 stays unset. */
export function clampBpm(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(BEAT_BPM_MAX, Math.max(BEAT_BPM_MIN, Math.round(value)));
}

/**
 * Step the manual tempo. An unset tempo starts at 120, which is a common
 * gym-music pulse, so one press produces a number the ring can use.
 */
export function stepBpm(value: number, direction: -1 | 1): number {
  const base = value > 0 ? value : 120;
  return clampBpm(base + direction * BEAT_BPM_STEP);
}
