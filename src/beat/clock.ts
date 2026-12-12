import { clampBpm } from './types';

/** A live beat is trusted this long, then the ring falls back. */
export const BEAT_HOLD_MS = 1800;

/** With no new beat for this long, the ring eases to a resting circle. */
export const BEAT_REST_MS = 1000;

/**
 * How often the ring may paint. Audio arrives faster than this.
 * Callers must not set React state for samples that `due` rejects.
 */
export const BEAT_FRAME_MS = 34;

/** Loudness poll. Native code keeps the sample. This interval must not render React. */
export const METER_POLL_MS = 32;

/** At most one visual update per `intervalMs`, no matter how fast samples arrive. */
export function createFrameClock(intervalMs = BEAT_FRAME_MS): { due(now: number): boolean } {
  let last = Number.NEGATIVE_INFINITY;
  return {
    due(now: number): boolean {
      if (!Number.isFinite(now) || now - last < intervalMs) return false;
      last = now;
      return true;
    },
  };
}

export type BeatOrigin = 'mic' | 'remote' | 'manual';

export interface BeatTick {
  origin: BeatOrigin;
  t: number;
  bpm: number;
}

export interface BeatAnchor {
  micAt: number;
  micBpm: number;
  remoteAt: number;
  remoteBpm: number;
  manualAt: number;
  manualBpm: number;
}

export interface BeatProjection {
  source: 'mic' | 'remote' | 'manual' | 'idle';
  bpm: number;
  /** 0 at the beat, rising toward 1 at the next one. */
  phase: number;
  /** 1 on the beat, falling off through the bar. */
  energy: number;
}

/**
 * A phone beat carries that phone's clock. A phone ahead of this TV would
 * keep every beat in the future, and the ring would never move.
 * Stamps that are already on this clock stay put. The rest use this TV's time.
 */
export function beatOnReceiverClock(at: number, now: number, holdMs = BEAT_HOLD_MS): number {
  if (!Number.isFinite(at) || at <= 0 || !Number.isFinite(now)) return now;
  if (at > now) return now;
  if (now - at > holdMs) return now;
  return Math.round(at);
}

export const IDLE_ANCHOR: BeatAnchor = {
  micAt: 0,
  micBpm: 0,
  remoteAt: 0,
  remoteBpm: 0,
  manualAt: 0,
  manualBpm: 0,
};

export function reduceBeat(anchor: BeatAnchor, tick: BeatTick, manualBpm: number): BeatAnchor {
  const bpm = clampBpm(tick.bpm);
  switch (tick.origin) {
    case 'mic':
      return { ...anchor, micAt: tick.t, micBpm: bpm || anchor.micBpm };
    case 'remote':
      return { ...anchor, remoteAt: tick.t, remoteBpm: bpm || anchor.remoteBpm };
    case 'manual':
      return { ...anchor, manualAt: tick.t, manualBpm: bpm || clampBpm(manualBpm) };
    default: {
      const unexpected: never = tick.origin;
      return unexpected;
    }
  }
}

/** Fast attack, then a fall so the ring is bright on the beat and calm after it. */
export function pulseEnvelope(phase: number): number {
  if (!Number.isFinite(phase)) return 0;
  const wrapped = ((phase % 1) + 1) % 1;
  return Math.exp(-wrapped * 4.2);
}

function phaseOf(now: number, at: number, bpm: number): number {
  if (at <= 0 || bpm < 40) return 0;
  const period = 60000 / bpm;
  const elapsed = now - at;
  if (elapsed < 0) return 0;
  return (elapsed % period) / period;
}

/**
 * Microphone first, then a paired phone, then the saved tap tempo.
 * The manual tempo is the standby, so a quiet room still pulses after a tap.
 */
export function projectBeat(anchor: BeatAnchor, now: number, savedBpm: number): BeatProjection {
  const manualBpm = clampBpm(anchor.manualBpm || savedBpm);
  if (anchor.micAt > 0 && now - anchor.micAt <= BEAT_HOLD_MS && now >= anchor.micAt) {
    const bpm = anchor.micBpm || manualBpm || 120;
    const phase = phaseOf(now, anchor.micAt, bpm);
    return { source: 'mic', bpm, phase, energy: pulseEnvelope(phase) };
  }
  if (anchor.remoteAt > 0 && now - anchor.remoteAt <= BEAT_HOLD_MS && now >= anchor.remoteAt) {
    const bpm = anchor.remoteBpm || manualBpm || 120;
    const phase = phaseOf(now, anchor.remoteAt, bpm);
    return { source: 'remote', bpm, phase, energy: pulseEnvelope(phase) };
  }
  if (manualBpm > 0) {
    const at = anchor.manualAt > 0 ? anchor.manualAt : now;
    const phase = phaseOf(now, at, manualBpm);
    return { source: 'manual', bpm: manualBpm, phase, energy: pulseEnvelope(phase) };
  }
  const breathe = ((now % 2800) + 2800) % 2800 / 2800;
  return { source: 'idle', bpm: 0, phase: breathe, energy: 0.18 };
}

/**
 * What the ring should draw. A live beat keeps its pulse. After a second
 * without one, the wave eases shut so a stopped paint cannot sit on a
 * deformed frame. A saved tap tempo keeps pulsing.
 */
export function frameForPaint(anchor: BeatAnchor, now: number, savedBpm: number): BeatProjection {
  const live = projectBeat(anchor, now, savedBpm);
  if (live.source === 'manual') return live;
  const last = Math.max(anchor.micAt, anchor.remoteAt);
  const silent = last > 0 ? now - last : Number.POSITIVE_INFINITY;
  if ((live.source === 'mic' || live.source === 'remote') && silent < BEAT_REST_MS) return live;
  if (Number.isFinite(silent) && silent < BEAT_REST_MS) {
    const t = Math.max(0, silent) / BEAT_REST_MS;
    return {
      source: 'idle',
      bpm: 0,
      phase: live.phase * (1 - t),
      energy: live.energy * (1 - t) + 0.08 * t,
    };
  }
  return { source: 'idle', bpm: 0, phase: 0, energy: 0.08 };
}
