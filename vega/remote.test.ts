import { describe, expect, it } from 'vitest';

import { mapRemoteEvent, type RemoteContext } from '../src/tv/remoteMap';
import { nextRunningFocus, transportPress, tvTransportButtons } from '../src/tv/timerTransport';
import { tvTabLink } from '../src/tv/tabFocus';
import { televisionMode } from './src/televisionMode';
import { normalizeKeplerEventType } from '../src/tv/keplerKeys';
import { remotePairUrl } from '../src/remote/pairLink';
import { settingsCategoryRows, settingsNeighbor, TV_SETTINGS_CATEGORIES } from '../src/tv/settingsLayout';
import { watchDirectLinkEnabled, watchLinkEnabled, watchPairingPath } from '../src/watch/gate';

const tvRunning: RemoteContext = {
  mode: 'countdown',
  controlsVisible: true,
  confirmOpen: false,
  stableControls: true,
  running: true,
};

describe('Vega remote keys', () => {
  it('treats Vega playpause as the play/pause toggle', () => {
    expect(normalizeKeplerEventType('playpause')).toBe('playPause');
    expect(mapRemoteEvent('playpause', tvRunning)).toEqual({ type: 'toggle' });
    expect(mapRemoteEvent(normalizeKeplerEventType('playpause'), tvRunning)).toEqual({ type: 'toggle' });
  });

  it('reaches Reset with the D-pad instead of a long Select', () => {
    const buttons = tvTransportButtons({
      phase: 'work',
      running: true,
      paused: false,
      mode: 'countdown',
    });
    expect(buttons.map((button) => button.role)).toEqual(['primary', 'reset']);
    expect(nextRunningFocus('primary', 'right', ['primary', 'reset'], { onScreenBack: false })).toBe('reset');
    expect(transportPress('reset', { running: true, phase: 'work' })).toBe('ask-reset');
    expect(mapRemoteEvent('select', tvRunning)).toEqual({ type: 'ignore' });
  });

  it('moves across every TV tab with Left and Right', () => {
    expect(tvTabLink(0, 3)).toMatchObject({ left: 0, right: 1, down: 'content' });
    expect(tvTabLink(1, 3)).toMatchObject({ left: 0, right: 2 });
    expect(tvTabLink(2, 3)).toMatchObject({ left: 1, right: 2 });
  });

  it('forces television layout when the runtime is Kepler', () => {
    expect(televisionMode('kepler', false)).toBe(true);
    expect(televisionMode('android', true)).toBe(true);
    expect(televisionMode('ios', false)).toBe(false);
  });

  it('pairs a phone over the relay with a QR that has no LAN address', () => {
    const url = remotePairUrl({ code: '123456', token: '0f'.repeat(16), lan: null });
    expect(url).toBe(`americana://remote?code=123456&t=${'0f'.repeat(16)}`);
    expect(url).not.toContain('lan=');
  });

  it('puts Pair a phone in the Vega Remote focus order when relay pairing is on', () => {
    const templates = ['template-0'];
    const palettes = ['palette-0'];
    const rows = settingsCategoryRows(templates, palettes, { includeWatch: false, phonePairing: true });
    const remote = TV_SETTINGS_CATEGORIES.findIndex((category) => category.id === 'remote');
    expect(settingsNeighbor({ zone: 'sidebar', index: remote }, 'right', rows)).toEqual({
      zone: 'detail',
      id: 'phone-pair',
    });
  });

  it('pairs an Apple Watch on Vega with the 6-digit relay code, not a native picker', () => {
    expect(watchLinkEnabled({ os: 'kepler', tv: true })).toBe(true);
    expect(watchDirectLinkEnabled({ os: 'kepler', tv: true })).toBe(false);
    expect(watchPairingPath(false)).toBe('relay-code');
    const templates = ['template-0'];
    const palettes = ['palette-0'];
    const rows = settingsCategoryRows(templates, palettes, { includeWatch: true, phonePairing: true });
    const remote = TV_SETTINGS_CATEGORIES.findIndex((category) => category.id === 'remote');
    expect(rows[remote]?.[0]?.ids).toEqual(['phone-pair', 'watch-action', 'watch-unpair']);
    expect(settingsNeighbor({ zone: 'detail', index: remote, id: 'phone-pair' }, 'down', rows)).toEqual({
      zone: 'detail',
      id: 'watch-action',
    });
  });
});
