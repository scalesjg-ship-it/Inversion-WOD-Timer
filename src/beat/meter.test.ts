import { afterEach, describe, expect, it, vi } from 'vitest';

import { METER_POLL_MS } from './clock';
import { beginMeter, stopMeter, subscribeLevels, useMeterNativeForTests } from './meter';

const native = vi.hoisted(() => ({
  begin: vi.fn(async () => '{"listening":true,"permission":"granted","detail":"listening"}'),
  stop: vi.fn(),
  level: vi.fn(() => 0.4),
  describe: vi.fn(() => '{"listening":false,"permission":"unknown","detail":"idle"}'),
}));

const resetCueAudioMode = vi.hoisted(() => vi.fn());

vi.mock('react-native', () => ({
  Platform: { OS: 'ios', isTV: false },
  PermissionsAndroid: {
    PERMISSIONS: { RECORD_AUDIO: 'android.permission.RECORD_AUDIO' },
    RESULTS: { GRANTED: 'granted' },
    request: async () => 'granted',
  },
}));

vi.mock('expo', () => ({
  requireOptionalNativeModule: () => native,
}));

vi.mock('../audio/sounds', () => ({
  resetCueAudioMode,
}));

describe('beat meter stop', () => {
  afterEach(() => {
    stopMeter();
    useMeterNativeForTests(undefined);
    native.begin.mockReset();
    native.stop.mockReset();
    native.level.mockReset();
    native.level.mockReturnValue(0.4);
    resetCueAudioMode.mockReset();
  });

  it('does not keep listening when stop wins while begin is still waiting', async () => {
    useMeterNativeForTests(native);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    native.begin.mockImplementation(async () => {
      await gate;
      return '{"listening":true,"permission":"granted","detail":"listening"}';
    });
    const levels: number[] = [];
    const unsubscribe = subscribeLevels((level) => levels.push(level));

    const pending = beginMeter(false);
    stopMeter();
    release();
    const reading = await pending;

    expect(reading.listening).toBe(false);
    expect(native.stop).toHaveBeenCalled();
    expect(resetCueAudioMode).toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve, METER_POLL_MS + 30));
    expect(levels).toEqual([]);
    unsubscribe();
  });
});
