import type { BeatTick } from './clock';

type BeatListener = (tick: BeatTick) => void;

const listeners = new Set<BeatListener>();

/** In-process only. A tick is a time and a tempo, never a sound. */
export function emitBeat(tick: BeatTick): void {
  for (const listener of listeners) listener(tick);
}

export function subscribeBeats(listener: BeatListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
