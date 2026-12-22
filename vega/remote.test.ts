import { describe, expect, it } from 'vitest';

import { mapRemoteEvent, type RemoteContext } from '../src/tv/remoteMap';
import { nextRunningFocus, transportPress, tvTransportButtons } from '../src/tv/timerTransport';
import { tvTabLink } from '../src/tv/tabFocus';
import { televisionMode } from './src/televisionMode';
import { normalizeKeplerEventType } from '../src/tv/keplerKeys';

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
});
