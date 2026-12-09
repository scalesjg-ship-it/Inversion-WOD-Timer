import { clampBpm } from './types';

/** Taps farther apart than this start a new count. */
const TAP_GAP_MS = 2000;
const MIN_INTERVAL_MS = Math.round(60000 / 220);
const MAX_INTERVAL_MS = Math.round(60000 / 40);

/**
 * Tap tempo. Two or more taps inside the window become a BPM.
 * A long gap throws away the earlier taps so the next song can start clean.
 */
export function tempoFromTaps(stamps: readonly number[], now: number): { stamps: number[]; bpm: number } {
  const kept = stamps.filter((stamp) => now - stamp <= TAP_GAP_MS && now - stamp >= 0);
  const recent = [...kept, now].slice(-6);
  const intervals: number[] = [];
  for (let index = 1; index < recent.length; index += 1) {
    const gap = recent[index] - recent[index - 1];
    if (gap >= MIN_INTERVAL_MS && gap <= MAX_INTERVAL_MS) intervals.push(gap);
  }
  if (intervals.length === 0) {
    return { stamps: recent.slice(-1), bpm: 0 };
  }
  const ordered = [...intervals].sort((left, right) => left - right);
  const median = ordered[Math.floor(ordered.length / 2)] ?? 0;
  return { stamps: recent, bpm: median > 0 ? clampBpm(60000 / median) : 0 };
}
