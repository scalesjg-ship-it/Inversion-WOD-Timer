import { describe, expect, it } from 'vitest';

import { BEAT_FRAME_MS, BEAT_HOLD_MS, BEAT_REST_MS, beatOnReceiverClock, createFrameClock, frameForPaint, IDLE_ANCHOR, METER_POLL_MS, projectBeat, pulseEnvelope, reduceBeat } from './clock';
import { createOnsetDetector } from './detect';
import { barOutsideDigits, equalizerBars, ringOutset, waveReach, wavyFramePath } from './geometry';
import { beatListenPlan, beatStatusLine } from './source';
import { tempoFromTaps } from './tempo';
import { clampBpm, stepBpm, stepSensitivity } from './types';
import { engineRestartDecision } from './watchdog';

describe('beat onset detector', () => {
  it('marks a steady 120 BPM pulse and ignores a quiet room', () => {
    const detector = createOnsetDetector(50);
    const beats: number[] = [];
    for (let time = 0; time <= 4000; time += 32) {
      const onBeat = time % 500 < 48 && time > 0;
      const sample = detector.push(onBeat ? 0.85 : 0.03, time);
      if (sample.beat) beats.push(time);
    }
    expect(beats.length).toBeGreaterThanOrEqual(6);
    expect(beats.length).toBeLessThanOrEqual(9);
    const gaps = beats.slice(1).map((time, index) => time - beats[index]);
    expect(gaps.every((gap) => gap >= 450 && gap <= 560)).toBe(true);

    const quiet = createOnsetDetector(100);
    let falseBeats = 0;
    for (let time = 0; time <= 3000; time += 32) {
      if (quiet.push(0.01, time).beat) falseBeats += 1;
    }
    expect(falseBeats).toBe(0);
  });

  it('asks for a clearer rise when sensitivity is low', () => {
    const soft = (sensitivity: number) => {
      const detector = createOnsetDetector(sensitivity);
      let beats = 0;
      for (let time = 0; time <= 2500; time += 32) {
        const bump = time % 600 < 40;
        if (detector.push(bump ? 0.16 : 0.05, time).beat) beats += 1;
      }
      return beats;
    };
    expect(soft(0)).toBe(0);
    expect(soft(100)).toBeGreaterThan(0);
  });
});

describe('beat clock', () => {
  it('prefers the microphone, then a phone, then tap tempo', () => {
    let anchor = reduceBeat(IDLE_ANCHOR, { origin: 'manual', t: 1_000, bpm: 100 }, 100);
    anchor = reduceBeat(anchor, { origin: 'mic', t: 5_000, bpm: 140 }, 100);
    anchor = reduceBeat(anchor, { origin: 'remote', t: 5_200, bpm: 128 }, 100);
    expect(projectBeat(anchor, 5_400, 100).source).toBe('mic');
    expect(projectBeat(anchor, 5_000 + BEAT_HOLD_MS + 1, 100).source).toBe('remote');
    expect(projectBeat(anchor, 5_200 + BEAT_HOLD_MS + 50, 100).source).toBe('manual');
    expect(projectBeat(IDLE_ANCHOR, 10_000, 0).source).toBe('idle');
  });

  it('is brightest at the beat and calmer later in the bar', () => {
    expect(pulseEnvelope(0)).toBeGreaterThan(pulseEnvelope(0.4));
    const anchor = reduceBeat(IDLE_ANCHOR, { origin: 'manual', t: 1_000, bpm: 120 }, 120);
    expect(projectBeat(anchor, 1_000, 120).energy).toBeGreaterThan(projectBeat(anchor, 1_250, 120).energy);
  });

  it('still hears a 120 BPM kick when paints are throttled', () => {
    const detector = createOnsetDetector(50);
    const clock = createFrameClock();
    let beats = 0;
    let paints = 0;
    for (let time = 0; time <= 4000; time += 5) {
      const kick = time % 500 < 30;
      const sample = detector.push(kick ? 0.55 : 0.03, time);
      if (sample.beat) beats += 1;
      if (clock.due(time)) paints += 1;
    }
    expect(beats).toBeGreaterThanOrEqual(6);
    expect(beats).toBeLessThanOrEqual(9);
    expect(paints).toBeGreaterThan(beats);
    expect(paints).toBeLessThanOrEqual(Math.ceil(4000 / BEAT_FRAME_MS) + 1);
  });

  it('paints about 30 times a second when levels arrive at audio rate', () => {
    expect(BEAT_FRAME_MS).toBeGreaterThanOrEqual(33);
    expect(BEAT_FRAME_MS).toBeLessThanOrEqual(40);
    expect(METER_POLL_MS).toBeGreaterThanOrEqual(32);
    const clock = createFrameClock();
    let paints = 0;
    // A fake meter: one level every 5ms, much faster than a display frame.
    for (let time = 0; time < 1000; time += 5) {
      if (clock.due(time)) paints += 1;
    }
    expect(paints).toBeGreaterThanOrEqual(28);
    expect(paints).toBeLessThanOrEqual(31);
    const burst = createFrameClock();
    let burstPaints = 0;
    for (let index = 0; index < 40; index += 1) {
      if (burst.due(100)) burstPaints += 1;
    }
    expect(burstPaints).toBe(1);
  });

  it('eases back to a resting circle a second after the last beat', () => {
    const anchor = reduceBeat(IDLE_ANCHOR, { origin: 'mic', t: 5_000, bpm: 120 }, 0);
    const live = frameForPaint(anchor, 5_040, 0);
    expect(live.source).toBe('mic');
    expect(live.energy).toBeGreaterThan(0.2);
    const rested = frameForPaint(anchor, 5_000 + BEAT_REST_MS, 0);
    expect(rested.phase).toBe(0);
    expect(rested.energy).toBeLessThan(0.15);
    expect(rested.source).toBe('idle');
  });

  it('restarts a stopped engine once, then waits until it has run again', () => {
    const first = engineRestartDecision({
      enabled: true,
      appActive: true,
      listening: false,
      restarts: 0,
      now: 10_000,
      lastRestartAt: 0,
    });
    expect(first.restart).toBe(true);
    expect(first.restarts).toBe(1);
    const again = engineRestartDecision({ ...first, now: 20_000, listening: false });
    expect(again.restart).toBe(false);
    expect(again.restarts).toBe(1);
    const heard = engineRestartDecision({ ...again, listening: true, now: 21_000 });
    expect(heard.restart).toBe(false);
    expect(heard.restarts).toBe(0);
    const dropped = engineRestartDecision({ ...heard, listening: false, now: 21_000 + 100 });
    expect(dropped.restart).toBe(false);
    const later = engineRestartDecision({ ...dropped, now: 21_000 + 100 + 2_000 });
    expect(later.restart).toBe(true);
  });
});

describe('tap tempo', () => {
  it('turns even taps into a BPM and starts over after a gap', () => {
    const first = tempoFromTaps([], 0);
    expect(first.bpm).toBe(0);
    const second = tempoFromTaps(first.stamps, 500);
    expect(second.bpm).toBe(120);
    const drifted = tempoFromTaps(second.stamps, 500 + 4000);
    expect(drifted.bpm).toBe(0);
    expect(stepBpm(0, 1)).toBe(125);
    expect(stepBpm(220, 1)).toBe(220);
    expect(clampBpm(10)).toBe(40);
    expect(stepSensitivity(50, -1)).toBe(40);
    expect(stepSensitivity(0, -1)).toBe(0);
  });
});

describe('beat ring geometry', () => {
  it('keeps every equalizer bar outside the digit box', () => {
    for (const size of [
      { width: 900, height: 220 },
      { width: 280, height: 84 },
      { width: 210, height: 72 },
    ]) {
      const bars = equalizerBars({ ...size, phase: 0.1, energy: 1, sensitivity: 80 });
      expect(bars.length).toBeGreaterThan(20);
      expect(bars.every((bar) => barOutsideDigits(bar, size.width, size.height))).toBe(true);
      const outset = ringOutset(size.width, size.height);
      expect(outset.y).toBeLessThan(outset.x);
    }
  });

  it('draws the pulse as a closed frame', () => {
    const path = wavyFramePath(400, 120, 8, 0.2);
    expect(path.startsWith('M')).toBe(true);
    expect(path.endsWith('Z')).toBe(true);
  });

  it('keeps the wave inside the screen around the clock', () => {
    const digit = { width: 360, height: 220 };
    const screen = { width: 390, height: 844 };
    const outset = ringOutset(digit.width, digit.height, screen.width, screen.height);
    const outerW = digit.width + outset.x * 2;
    const outerH = digit.height + outset.y * 2;
    expect(outerW).toBeLessThanOrEqual(screen.width);
    expect(outerH).toBeLessThanOrEqual(screen.height);
    expect(outset.x).toBeLessThanOrEqual((screen.width - digit.width) / 2);
    for (const echo of [0, 1, 2]) {
      expect(waveReach(outset, 1, echo, 3)).toBeLessThanOrEqual(Math.min(outset.x, outset.y));
    }
    const tight = ringOutset(390, 220, 390, 844);
    expect(tight.x).toBe(0);
    expect(waveReach(tight, 1, 2, 3)).toBe(0);
  });
});

describe('which device listens', () => {
  it('uses the phone mic, an external mic on Apple TV, and nothing on Fire TV or Android TV', () => {
    expect(beatListenPlan({ os: 'ios', tv: false, fireTv: false }).kind).toBe('device-mic');
    expect(beatListenPlan({ os: 'android', tv: false, fireTv: false }).listen).toBe(true);
    expect(beatListenPlan({ os: 'ios', tv: true, fireTv: false })).toMatchObject({ listen: true, kind: 'tvos-external-mic' });
    expect(beatListenPlan({ os: 'android', tv: true, fireTv: false }).listen).toBe(false);
    expect(beatListenPlan({ os: 'android', tv: true, fireTv: true }).listen).toBe(false);
    expect(beatListenPlan({ os: 'kepler', tv: true, fireTv: true })).toMatchObject({
      listen: false,
      kind: 'none',
      fallback: 'No microphone, use tap tempo.',
    });
    expect(beatListenPlan({ os: 'android', tv: true, fireTv: true }).fallback).toContain('Fire TV');
    const off = beatStatusLine({
      enabled: false,
      plan: beatListenPlan({ os: 'ios', tv: false, fireTv: false }),
      permission: 'unknown',
      listening: false,
      source: 'idle',
      bpm: 0,
    });
    expect(off).toContain('Off');
    expect(beatListenPlan({ os: 'ios', tv: true, fireTv: false }).fallback).toContain('Connect your phone');
    const waiting = beatStatusLine({
      enabled: true,
      plan: beatListenPlan({ os: 'ios', tv: true, fireTv: false }),
      permission: 'unknown',
      listening: false,
      source: 'idle',
      bpm: 0,
    });
    expect(waiting).toContain('Connect your phone');
    expect(waiting).toContain('No beats are arriving');
  });

  it('puts a phone beat that is ahead of this TV onto this TV clock', () => {
    const now = 10_000;
    expect(beatOnReceiverClock(now - 400, now)).toBe(now - 400);
    expect(beatOnReceiverClock(now + 5_000, now)).toBe(now);
    expect(beatOnReceiverClock(now - BEAT_HOLD_MS - 50, now)).toBe(now);
    const skewed = beatOnReceiverClock(now + 5_000, now);
    const anchor = reduceBeat(IDLE_ANCHOR, { origin: 'remote', t: skewed, bpm: 120 }, 0);
    expect(projectBeat(anchor, now, 0).source).toBe('remote');
  });
});
