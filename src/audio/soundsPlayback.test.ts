import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const created = vi.hoisted(() => {
  const players: {
    volume: number;
    play: ReturnType<typeof vi.fn>;
    pause: ReturnType<typeof vi.fn>;
    seekTo: ReturnType<typeof vi.fn>;
  }[] = [];
  return {
    players,
    createAudioPlayer: vi.fn(() => {
      const player = {
        volume: 1,
        play: vi.fn(),
        pause: vi.fn(),
        seekTo: vi.fn(async () => undefined),
      };
      players.push(player);
      return player;
    }),
    setAudioModeAsync: vi.fn(async () => undefined),
  };
});

vi.mock('expo-audio', () => ({
  createAudioPlayer: created.createAudioPlayer,
  setAudioModeAsync: created.setAudioModeAsync,
}));

vi.mock('expo-haptics', () => ({
  notificationAsync: vi.fn(async () => undefined),
  impactAsync: vi.fn(async () => undefined),
  NotificationFeedbackType: { Warning: 'warning' },
  ImpactFeedbackStyle: { Light: 'light', Heavy: 'heavy' },
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'ios', isTV: false },
}));

vi.mock('@/src/audio/ciSilence', async () => await import('./ciSilence'));
vi.mock('@/src/audio/mode', async () => await import('./mode'));
vi.mock('@/src/timer/engine', async () => await import('../timer/engine'));
vi.mock('@/src/tv/controls', () => ({
  allowsDeviceHaptics: () => false,
}));

vi.mock('../../assets/sounds/bell.wav', () => ({ default: 1 }));
vi.mock('../../assets/sounds/one.wav', () => ({ default: 2 }));
vi.mock('../../assets/sounds/part.wav', () => ({ default: 3 }));
vi.mock('../../assets/sounds/start.wav', () => ({ default: 4 }));
vi.mock('../../assets/sounds/three.wav', () => ({ default: 5 }));
vi.mock('../../assets/sounds/tick.wav', () => ({ default: 6 }));
vi.mock('../../assets/sounds/two.wav', () => ({ default: 7 }));
vi.mock('../../assets/sounds/warning.wav', () => ({ default: 8 }));

describe('cue playback', () => {
  const previous = process.env.EXPO_PUBLIC_CI_SILENT_CUES;

  beforeEach(() => {
    created.players.length = 0;
    created.createAudioPlayer.mockClear();
    created.setAudioModeAsync.mockClear();
    vi.resetModules();
  });

  afterEach(() => {
    if (previous == null) delete process.env.EXPO_PUBLIC_CI_SILENT_CUES;
    else process.env.EXPO_PUBLIC_CI_SILENT_CUES = previous;
  });

  it('plays release cues at full volume', async () => {
    delete process.env.EXPO_PUBLIC_CI_SILENT_CUES;
    const { playSound } = await import('./sounds');
    await playSound('start');
    expect(created.createAudioPlayer).toHaveBeenCalledTimes(1);
    expect(created.players[0]?.volume).toBe(1);
    expect(created.players[0]?.seekTo).toHaveBeenCalledWith(0);
    expect(created.players[0]?.play).toHaveBeenCalledTimes(1);
    expect(created.setAudioModeAsync).toHaveBeenCalledTimes(1);
  });

  it('still walks a cue batch without opening a player when CI silence is on', async () => {
    process.env.EXPO_PUBLIC_CI_SILENT_CUES = '1';
    const { playCueBatch, playSound, unlockAudio } = await import('./sounds');
    unlockAudio();
    await playSound('start');
    await playCueBatch([{ type: 'roundEnd', round: 1 }]);
    expect(created.createAudioPlayer).not.toHaveBeenCalled();
    expect(created.setAudioModeAsync).not.toHaveBeenCalled();
    expect(created.players).toEqual([]);
  });
});
