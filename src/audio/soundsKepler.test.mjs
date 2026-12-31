import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  Platform: { OS: 'kepler', isTV: true },
  Image: { resolveAssetSource: () => null },
  PermissionsAndroid: {
    PERMISSIONS: { RECORD_AUDIO: 'android.permission.RECORD_AUDIO' },
    RESULTS: { GRANTED: 'granted' },
    request: async () => 'denied',
  },
}));

vi.mock('expo', () => ({
  requireOptionalNativeModule: () => null,
}));

vi.mock('@amazon-devices/react-native-w3cmedia', () => ({
  AudioPlayer: class {
    volume = 1;
    src = '';
    currentTime = 0;
    async initialize() {}
    async play() {}
    pause() {}
  },
}));

vi.mock('@/src/audio/ciSilence', async () => await import('./ciSilence.ts'));
vi.mock('@/src/audio/cueAssets', async () => await import('./cueAssets.ts'));
vi.mock('@/src/timer/engine', async () => await import('../timer/engine.ts'));

vi.mock('../../assets/sounds/bell.wav', () => ({ default: 1 }));
vi.mock('../../assets/sounds/one.wav', () => ({ default: 2 }));
vi.mock('../../assets/sounds/part.wav', () => ({ default: 3 }));
vi.mock('../../assets/sounds/start.wav', () => ({ default: 4 }));
vi.mock('../../assets/sounds/three.wav', () => ({ default: 5 }));
vi.mock('../../assets/sounds/tick.wav', () => ({ default: 6 }));
vi.mock('../../assets/sounds/two.wav', () => ({ default: 7 }));
vi.mock('../../assets/sounds/warning.wav', () => ({ default: 8 }));

vi.mock('./sounds', async () => await import('./sounds.kepler.ts'));

describe('Vega launch audio parity', () => {
  it('exports resetCueAudioMode from sounds.kepler so BeatProvider stopMeter() does not throw on launch', async () => {
    const soundsKepler = await import('./sounds.kepler.ts');
    expect(typeof soundsKepler.resetCueAudioMode).toBe('function');
    expect(() => soundsKepler.resetCueAudioMode()).not.toThrow();

    const { stopMeter } = await import('../beat/meter.ts');
    expect(() => stopMeter()).not.toThrow();
  });
});
