import { describe, expect, it } from 'vitest';

import { canSeek, canStepRound, mapRemoteCommand, primaryCommand } from './commands';
import { buildRemoteState } from './face';
import {
  decodeMessage,
  encodeForPeer,
  encodeMessage,
  presetsMessage,
  readMessage,
  REMOTE_CAPABILITIES,
  REMOTE_MAX_BYTES,
  REMOTE_PRESET_LIMIT,
  REMOTE_PROTOCOL_MIN,
  REMOTE_PROTOCOL_VERSION,
  updateAppMessage,
  WATCH_COMMAND_NAMES,
  utf8Size,
  type RemoteMessage,
  type RemoteState,
} from './protocol';
import { decodeMessage as decodeWatch, WATCH_COMMANDS } from '../watch/protocol';
import { mapWatchCommand } from '../watch/commands';
import type { TimerConfig, TimerSnapshot } from '../timer/types';

function roundTrip(message: RemoteMessage) {
  expect(decodeMessage(encodeMessage(message))).toEqual(message);
}

const base: RemoteState = {
  v: 1,
  type: 'state',
  seq: 9,
  phase: 'rest',
  running: true,
  paused: false,
  timeText: '00:51',
  phaseText: 'REST',
  roundText: 'Round 3 of 5',
  round: 3,
  totalRounds: 5,
  primary: 'pause',
  canReset: true,
};

describe('shared remote protocol', () => {
  it('is one protocol: the watch names are the same wire format', () => {
    expect(WATCH_COMMANDS).toBe(WATCH_COMMAND_NAMES);
    const line = encodeMessage({ v: 1, type: 'command', id: 'p1', name: 'nextRound' });
    expect(decodeWatch(line)).toEqual(decodeMessage(line));
  });

  it('runs version 1 and version 2, and names a version it will not run', () => {
    expect(REMOTE_PROTOCOL_VERSION).toBe(2);
    expect(REMOTE_PROTOCOL_MIN).toBe(1);
    const legacy = '{"v":1,"type":"command","id":"abc","name":"pause"}';
    expect(decodeMessage(legacy)).toEqual({ v: 1, type: 'command', id: 'abc', name: 'pause' });
    const stamped = decodeMessage(JSON.stringify({ v: 1, type: 'command', id: 'abc', name: 'pause', at: 1_700_000_000_000 }));
    expect(stamped).toMatchObject({ v: 1, type: 'command', id: 'abc', name: 'pause', at: 1_700_000_000_000 });
    expect(decodeMessage(JSON.stringify({ v: 2, type: 'command', id: 'abc', name: 'pause' }))).toEqual({
      v: 2,
      type: 'command',
      id: 'abc',
      name: 'pause',
    });
    expect(decodeMessage(JSON.stringify({ v: 3, type: 'command', id: 'abc', name: 'pause' }))).toBeNull();
    expect(readMessage(JSON.stringify({ v: 3, type: 'command', id: 'abc', name: 'pause' }))).toEqual({
      ok: false,
      reason: 'version',
      version: 3,
    });
    expect(readMessage(JSON.stringify({ v: 0, type: 'state' }))).toEqual({ ok: false, reason: 'version', version: 0 });
    const oldState = decodeMessage(JSON.stringify({ ...base, seq: 1 }));
    expect(oldState).toMatchObject({ type: 'state', phase: 'rest' });
    expect(oldState).not.toHaveProperty('sync');
    expect(oldState).not.toHaveProperty('elapsedMs');
    const watch = decodeWatch(JSON.stringify({ ...base, elapsedMs: 1200, wall: 1_700_000_000_000, sync: true, echo: 'abc', tvName: 'Northside' }));
    expect(watch).toMatchObject({ type: 'state', phase: 'rest', primary: 'pause', timeText: '00:51' });
  });

  it('puts capabilities on state and rewrites version 2 down to 1 for an older peer', () => {
    const state: RemoteState = { ...base, v: 2, cap: [...REMOTE_CAPABILITIES] };
    expect(decodeMessage(encodeMessage(state))).toEqual(state);
    const legacy = JSON.parse(encodeForPeer(state, 1).trim()) as RemoteState;
    expect(legacy.v).toBe(1);
    expect(legacy.cap).toEqual([...REMOTE_CAPABILITIES]);
    expect(decodeMessage(encodeForPeer(state, 1))).toMatchObject({ v: 1, phase: 'rest', cap: [...REMOTE_CAPABILITIES] });
    expect(updateAppMessage('tv')).toBe('Update Anthem Gym Timer on your TV');
    expect(updateAppMessage('phone')).toBe('Update Anthem Gym Timer on your phone');
    expect(updateAppMessage('watch')).toBe('Update Anthem Gym Timer on your Apple Watch');
  });

  it('acknowledges an unknown command and still drops TV remote keys', () => {
    expect(decodeMessage(JSON.stringify({ v: 1, type: 'command', id: 'x', name: 'skip' }))).toEqual({
      v: 1,
      type: 'command',
      id: 'x',
      name: 'unknown',
      unknown: 'skip',
    });
    expect(decodeMessage(JSON.stringify({ v: 2, type: 'notice', code: 'update', device: 'phone' }))).toEqual({
      v: 2,
      type: 'notice',
      code: 'update',
      device: 'phone',
    });
  });

  it('round-trips the phone commands, presets, and bye', () => {
    for (const name of ['seekBack', 'seekForward', 'previousRound', 'nextRound', 'sync'] as const) {
      roundTrip({ v: 1, type: 'command', id: `c-${name}`, name });
    }
    roundTrip({ v: 1, type: 'command', id: 'c-p', name: 'preset', presetId: 'saved:preset-lx2-ab12cd' });
    roundTrip({ v: 1, type: 'command', id: 'c-b', name: 'setBrand', gymName: 'North Gym' });
    roundTrip({
      v: 1,
      type: 'command',
      id: 'c-l',
      name: 'logoBegin',
      transfer: 'abcd1234',
      chunks: 2,
      bytes: 48,
      mime: 'png',
    });
    roundTrip({ v: 1, type: 'ack', id: 'c-p', ok: true, action: 'preset' });
    roundTrip({ v: 1, type: 'presets', seq: 3, items: [{ id: 'builtin:tabata', name: 'Tabata', detail: '20s on' }] });
    roundTrip({ v: 1, type: 'bye' });
    roundTrip({ v: 1, type: 'beat', t: 1_700_000_000_000, bpm: 128 });
    roundTrip({ v: 1, type: 'beat', t: 50, bpm: 0 });
    expect(decodeMessage(JSON.stringify({ v: 1, type: 'beat', t: 0, bpm: 120 }))).toBeNull();
    expect(decodeMessage(JSON.stringify({ v: 1, type: 'beat', t: 50, bpm: 400 }))).toBeNull();
  });

  it('rejects a preset command without a usable id and still rejects TV keys', () => {
    expect(decodeMessage(JSON.stringify({ v: 1, type: 'command', id: 'x', name: 'preset' }))).toBeNull();
    expect(decodeMessage(JSON.stringify({ v: 1, type: 'command', id: 'x', name: 'preset', presetId: 'has space' }))).toBeNull();
    for (const name of ['back', 'menu', 'exit']) {
      expect(decodeMessage(JSON.stringify({ v: 1, type: 'command', id: 'x', name }))).toBeNull();
    }
  });

  it('keeps the watch state exact and adds phone fields only when they are valid', () => {
    roundTrip(base);
    const full: RemoteState = { ...base, color: '#22C55E', label: 'Boxing', active: true, canSeek: true, canStep: true, lan: '10.0.0.5:47820' };
    roundTrip(full);
    const bad = decodeMessage(JSON.stringify({ ...base, color: 'red', lan: 'example.com:80', label: '' }));
    expect(bad).toEqual(base);
  });

  it('fits a long preset list into one line', () => {
    const items = Array.from({ length: 40 }, (_, index) => ({
      id: `saved:preset-${index}`,
      name: `Preset number ${index} with a long name that will be clipped`,
      detail: '10s lead-in · 05:00 on / 01:00 off · 12 rounds · warn 30s and more text',
    }));
    const message = presetsMessage(1, items);
    expect(message.items.length).toBeLessThanOrEqual(REMOTE_PRESET_LIMIT);
    expect(message.items[0]?.name.length).toBeLessThanOrEqual(40);
    expect(utf8Size(JSON.stringify(message))).toBeLessThanOrEqual(REMOTE_MAX_BYTES);
    expect(decodeMessage(encodeMessage(message))).toEqual(message);
  });
});

describe('remote command mapping', () => {
  const idle = { phase: 'idle' as const, running: false, paused: false, totalRounds: 5 };
  const work = { phase: 'work' as const, running: true, paused: false, totalRounds: 5 };
  const single = { phase: 'work' as const, running: true, paused: false, totalRounds: 1 };

  it('seeks only after the clock leaves idle', () => {
    expect(mapRemoteCommand('seekForward', idle)).toBe('ignore');
    expect(mapRemoteCommand('seekBack', work)).toBe('seekBack');
    expect(mapRemoteCommand('seekForward', { ...work, running: false, paused: true })).toBe('seekForward');
    expect(canSeek(idle)).toBe(false);
  });

  it('steps rounds only when there is more than one', () => {
    expect(mapRemoteCommand('nextRound', work)).toBe('nextRound');
    expect(mapRemoteCommand('previousRound', single)).toBe('ignore');
    expect(mapRemoteCommand('nextRound', idle)).toBe('ignore');
    expect(canStepRound({ phase: 'finished', running: false, paused: false, totalRounds: 3 })).toBe(true);
  });

  it('leaves presets and sync to the hub', () => {
    expect(mapRemoteCommand('preset', work)).toBe('ignore');
    expect(mapRemoteCommand('sync', work)).toBe('ignore');
  });

  it('gives the watch only its four actions', () => {
    expect(mapWatchCommand('seekForward', work)).toBe('ignore');
    expect(mapWatchCommand('pause', work)).toBe('pause');
  });

  it('picks the primary button the TV shows', () => {
    expect(primaryCommand({ running: true, paused: false })).toBe('pause');
    expect(primaryCommand({ running: false, paused: true })).toBe('resume');
    expect(primaryCommand({ running: false, paused: false })).toBe('start');
  });
});

describe('remote state for phones', () => {
  const config: TimerConfig = { mode: 'intervals', leadInSeconds: 10, workSeconds: 180, restSeconds: 60, rounds: 3, warningSeconds: 10 };
  const snapshot: TimerSnapshot = {
    phase: 'work',
    round: 2,
    totalRounds: 3,
    displayMs: 61_000,
    remainingInPhaseMs: 61_000,
    elapsedInPhaseMs: 119_000,
    warningActive: false,
    running: true,
    paused: false,
    totalElapsedMs: 300_000,
    segmentIndex: 3,
  };

  it('adds color, label, and the live buttons, and the watch still reads it', () => {
    const state = buildRemoteState(snapshot, config, 4, { active: true, color: '#FF4D2E', label: 'Boxing', lan: '192.168.1.20:47820' });
    expect(state).toMatchObject({ active: true, canSeek: true, canStep: true, color: '#FF4D2E', label: 'Boxing', lan: '192.168.1.20:47820' });
    const watch = decodeWatch(encodeMessage(state));
    expect(watch).toMatchObject({ type: 'state', phase: 'work', primary: 'pause', round: 2 });
  });

  it('turns the buttons off when no timer is open', () => {
    const state = buildRemoteState(snapshot, config, 5, { active: false, color: 'not-a-color' });
    expect(state).toMatchObject({ active: false, canSeek: false, canStep: false });
    expect(state.color).toBeUndefined();
    expect(state.lan).toBeUndefined();
  });
});
