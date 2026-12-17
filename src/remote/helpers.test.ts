import { describe, expect, it } from 'vitest';

import { encodeUtf8 } from '../branding/lan/bytes';
import { INTERVAL_PRESETS } from '../timer/presets';
import type { SavedPreset } from '../timer/presetStore';
import { phoneUnpairId, settingsCategoryRows, settingsNeighbor } from '../tv/settingsLayout';

import { deviceConnection, deviceLabel, relaySnapshotFor } from './deviceStatus';
import { encodeFrame, LAN_FRAME_MAX_BYTES, lanEndpoint, LineDecoder, parseLanEndpoint } from './lan/framing';
import { parseRemotePairParams, remotePairUrl } from './pairLink';
import { connectionLabel, needsConfirm, remoteControls } from './phone/view';
import { remotePresetItems, resolveRemotePreset } from './presets';
import type { RemoteState } from './protocol';
import type { RelaySnapshot, RemoteDeviceStatus } from './relay/session';

describe('LAN framing', () => {
  it('splits lines on bytes, so a character cut across reads survives', () => {
    const decoder = new LineDecoder();
    const bytes = encodeUtf8('{"label":"Round 1 — Boxing"}\n{"a":1}\n{"b"');
    const cut = bytes.indexOf(0xe2) + 1;
    expect(decoder.push(bytes.slice(0, cut))).toEqual([]);
    expect(decoder.push(bytes.slice(cut))).toEqual([{ label: 'Round 1 — Boxing' }, { a: 1 }]);
    expect(decoder.push(':2}\n')).toEqual([{ b: 2 }]);
  });

  it('drops a peer that never sends a newline', () => {
    const decoder = new LineDecoder();
    decoder.push('x'.repeat(LAN_FRAME_MAX_BYTES + 10));
    expect(decoder.overflowed).toBe(true);
    expect(encodeFrame({ big: 'x'.repeat(LAN_FRAME_MAX_BYTES) })).toBeNull();
  });

  it('reads and writes ip:port endpoints', () => {
    expect(lanEndpoint('192.168.1.20', 47820)).toBe('192.168.1.20:47820');
    expect(lanEndpoint('tv.local', 47820)).toBeNull();
    expect(lanEndpoint('192.168.1.20', 0)).toBeNull();
    expect(parseLanEndpoint('10.0.0.2:80')).toEqual({ host: '10.0.0.2', port: 80 });
    expect(parseLanEndpoint('300.0.0.2:80')).toBeNull();
    expect(parseLanEndpoint('10.0.0.2:70000')).toBeNull();
  });
});

describe('pairing link in the QR code', () => {
  it('carries the code, token, and address, and reads back', () => {
    const url = remotePairUrl({ code: '814 947', token: '0f'.repeat(16), lan: '192.168.1.20:47820' });
    expect(url).toBe(`americana://remote?code=814947&t=${'0f'.repeat(16)}&lan=192.168.1.20:47820`);
    expect(parseRemotePairParams({ code: '814947', t: '0f'.repeat(16), lan: '192.168.1.20:47820' })).toEqual({
      code: '814947',
      token: '0f'.repeat(16),
      lan: { host: '192.168.1.20', port: 47820 },
    });
  });

  it('leaves out what it does not have and ignores junk', () => {
    expect(remotePairUrl({ code: '123456', token: null, lan: null })).toBe('americana://remote?code=123456');
    expect(remotePairUrl({ code: '12345', token: null, lan: null })).toBeNull();
    expect(parseRemotePairParams({ code: ['123456'], t: 'nope', lan: 'x' })).toEqual({ code: '123456', token: null, lan: null });
    expect(parseRemotePairParams({})).toBeNull();
  });
});

describe('presets a phone can start', () => {
  const saved: SavedPreset[] = [
    { id: 'preset-a', name: 'Team WOD', mode: 'amrap', config: { mode: 'amrap', leadInSeconds: 10, workSeconds: 720, restSeconds: 0, rounds: 1, warningSeconds: 0 }, updatedAt: 1 },
    { id: 'preset-b', name: 'Sparring', mode: 'intervals', config: { mode: 'intervals', leadInSeconds: 10, workSeconds: 120, restSeconds: 30, rounds: 6, warningSeconds: 10 }, updatedAt: 2 },
  ];

  it('lists the built-in rounds, then saved presets newest first', () => {
    const items = remotePresetItems(saved);
    expect(items.slice(0, INTERVAL_PRESETS.length).map((item) => item.id)).toEqual(
      INTERVAL_PRESETS.map((preset) => `builtin:${preset.id}`),
    );
    expect(items.slice(INTERVAL_PRESETS.length).map((item) => item.name)).toEqual(['Sparring', 'Team WOD']);
  });

  it('resolves an id to a timer, and a deleted one to nothing', () => {
    expect(resolveRemotePreset('builtin:boxing', saved)).toMatchObject({ label: 'Boxing', config: { mode: 'intervals', rounds: 3 } });
    expect(resolveRemotePreset('saved:preset-a', saved)).toMatchObject({ label: 'Team WOD', config: { mode: 'amrap' } });
    expect(resolveRemotePreset('saved:gone', saved)).toBeNull();
    expect(resolveRemotePreset('other', saved)).toBeNull();
  });
});

describe('TV device status', () => {
  const hub: RelaySnapshot = { phase: 'pairing', code: '123456', expiresAt: 99, paired: true };
  const phone: RemoteDeviceStatus = { pairingId: 'ab'.repeat(16), device: 'phone', name: 'iPhone', pairedAt: 1, connected: true, via: 'lan', proto: 2 };
  const watch: RemoteDeviceStatus = { pairingId: 'cd'.repeat(16), device: 'watch', name: null, pairedAt: 1, connected: false, via: null, proto: 1 };

  it('keeps the watch pane about watches and the phone pane about phones', () => {
    expect(relaySnapshotFor('watch', hub, [phone], 'phone', true)).toEqual({ phase: 'off', code: null, expiresAt: null, paired: false });
    expect(relaySnapshotFor('watch', hub, [phone, watch], 'watch', true)).toMatchObject({ phase: 'pairing', code: '123456', paired: true });
    expect(relaySnapshotFor('watch', { ...hub, code: null }, [phone, watch], null, true).phase).toBe('reconnecting');
    expect(relaySnapshotFor('phone', { ...hub, code: null }, [phone, watch], null, true).phase).toBe('connected');
  });

  it('labels each paired controller', () => {
    expect(deviceLabel(phone)).toBe('iPhone · ABAB');
    expect(deviceLabel(watch)).toBe('Apple Watch · CDCD');
    expect(deviceConnection(phone)).toBe('Connected on Wi-Fi');
    expect(deviceConnection(watch)).toBe('Not connected');
  });

  it('puts each paired phone on its own Remote row, with the watch rows after on Apple TV', () => {
    const rows = (includeWatch: boolean) =>
      settingsCategoryRows([], [], { includeWatch, phoneIds: ['p1', 'p2'] }).at(-1)?.[0]?.ids;
    expect(rows(false)).toEqual(['phone-pair', phoneUnpairId('p1'), phoneUnpairId('p2')]);
    expect(rows(true)).toEqual(['phone-pair', phoneUnpairId('p1'), phoneUnpairId('p2'), 'watch-action', 'watch-unpair']);
    const pending = settingsCategoryRows([], [], { includeWatch: false, phoneIds: [], pendingApproval: true });
    const remote = pending.at(-1) ?? [];
    expect(remote[0]?.ids).toEqual(['pair-allow', 'pair-deny']);
    expect(remote[1]?.ids[0]).toBe('phone-pair');
    const index = pending.length - 1;
    expect(settingsNeighbor({ zone: 'detail', index, id: 'phone-pair' }, 'up', pending)).toEqual({
      zone: 'detail',
      id: 'pair-allow',
    });
    expect(settingsNeighbor({ zone: 'detail', index, id: 'pair-allow' }, 'down', pending)).toEqual({
      zone: 'detail',
      id: 'phone-pair',
    });
    expect(settingsNeighbor({ zone: 'detail', index, id: 'pair-allow' }, 'right', pending)).toEqual({
      zone: 'detail',
      id: 'pair-deny',
    });
    expect(settingsNeighbor({ zone: 'sidebar', index }, 'right', pending)).toEqual({
      zone: 'detail',
      id: 'pair-allow',
    });
  });
});

describe('phone remote view', () => {
  const state: RemoteState = {
    v: 1,
    type: 'state',
    seq: 1,
    phase: 'work',
    running: false,
    paused: true,
    timeText: '01:00',
    phaseText: 'WORK',
    roundText: 'Round 1 of 1',
    round: 1,
    totalRounds: 1,
    primary: 'resume',
    canReset: true,
    active: true,
    canSeek: true,
    canStep: false,
  };

  it('enables what the TV says, and nothing while disconnected', () => {
    expect(remoteControls(state, true)).toEqual({
      active: true,
      primary: { command: 'resume', label: 'Resume' },
      canSeek: true,
      canStep: false,
      canReset: true,
    });
    expect(remoteControls(state, false).primary).toBeNull();
    expect(remoteControls({ ...state, active: false }, true)).toMatchObject({ active: false, primary: null, canSeek: false });
  });

  it('asks before resetting or replacing a running timer', () => {
    expect(needsConfirm('reset', state)).toBe(true);
    expect(needsConfirm('preset', state)).toBe(true);
    expect(needsConfirm('preset', { ...state, active: false })).toBe(false);
    expect(needsConfirm('pause', state)).toBe(false);
  });

  it('names the connection', () => {
    expect(connectionLabel({ status: 'connected', via: 'lan' })).toBe('Connected on Wi-Fi');
    expect(connectionLabel({ status: 'connected', via: 'relay' })).toBe('Connected over the internet');
    expect(connectionLabel({ status: 'connecting', via: null })).toBe('Connecting to the TV…');
  });
});
