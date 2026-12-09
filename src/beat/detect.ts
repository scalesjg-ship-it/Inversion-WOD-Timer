import { clampBpm, clampSensitivity } from './types';

const MIN_INTERVAL_MS = 250;
const MAX_INTERVAL_MS = 1500;

export interface OnsetSample {
  beat: boolean;
  /** 0 until two beats have a usable gap. */
  bpm: number;
  /** 0..1, how hard this sample rose above the recent level. Not stored. */
  energy: number;
}

/**
 * Energy onset detector. It keeps a short list of loudness numbers and
 * forgets them as new ones arrive. It never keeps audio samples.
 */
export interface OnsetDetector {
  push(level: number, timeMs: number): OnsetSample;
}

export function createOnsetDetector(sensitivity: number): OnsetDetector {
  const gain = clampSensitivity(sensitivity) / 100;
  const multiplier = 3.4 - gain * 2.1;
  const floor = 0.16 - gain * 0.14;
  const samples: number[] = [];
  const fluxes: number[] = [];
  const intervals: number[] = [];
  let lastBeat = -1_000_000;

  const bpmNow = (): number => {
    if (intervals.length === 0) return 0;
    const ordered = [...intervals].sort((left, right) => left - right);
    const median = ordered[Math.floor(ordered.length / 2)] ?? 0;
    return median > 0 ? clampBpm(60000 / median) : 0;
  };

  return {
    push(level: number, timeMs: number): OnsetSample {
      const safe = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
      const history = samples.slice(-12);
      const average = history.length === 0 ? safe : history.reduce((sum, item) => sum + item, 0) / history.length;
      samples.push(safe);
      if (samples.length > 24) samples.shift();
      const flux = Math.max(0, safe - average);
      fluxes.push(flux);
      if (fluxes.length > 20) fluxes.shift();
      const orderedFlux = [...fluxes].sort((left, right) => left - right);
      const medianFlux = orderedFlux[Math.floor(orderedFlux.length / 2)] ?? 0;
      const threshold = Math.max(floor, medianFlux * multiplier + floor * 0.25);
      const beat = timeMs - lastBeat >= MIN_INTERVAL_MS && flux >= threshold && safe >= floor && flux > 0.01;
      if (beat) {
        if (lastBeat > 0) {
          const interval = timeMs - lastBeat;
          if (interval <= MAX_INTERVAL_MS) {
            intervals.push(interval);
            if (intervals.length > 4) intervals.shift();
          } else {
            intervals.length = 0;
          }
        }
        lastBeat = timeMs;
      }
      return {
        beat,
        bpm: bpmNow(),
        energy: Math.max(0, Math.min(1, flux / 0.45)),
      };
    },
  };
}
