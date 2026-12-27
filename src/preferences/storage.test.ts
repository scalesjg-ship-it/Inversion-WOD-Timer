import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_PREFERENCES, PREFERENCES_STORAGE_KEY, loadPreferences, sanitizePreferences, savePreferences } from './storage';

vi.mock('@react-native-async-storage/async-storage', () => {
  const memory = new Map<string, string>();
  return {
    default: {
      getItem: async (key: string) => memory.get(key) ?? null,
      setItem: async (key: string, value: string) => {
        memory.set(key, value);
      },
      removeItem: async (key: string) => {
        memory.delete(key);
      },
      clear: async () => {
        memory.clear();
      },
    },
  };
});

describe('voice countdown preference', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('stays off when nothing is stored', async () => {
    expect(sanitizePreferences(undefined)).toEqual(DEFAULT_PREFERENCES);
    expect(sanitizePreferences({ voiceCountdown: 'yes' })).toEqual(DEFAULT_PREFERENCES);
    expect(await loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  });

  it('saves an explicit on and reads it back', async () => {
    await savePreferences({ ...DEFAULT_PREFERENCES, voiceCountdown: true });
    expect(await AsyncStorage.getItem(PREFERENCES_STORAGE_KEY)).toContain('"voiceCountdown":true');
    expect(await loadPreferences()).toEqual({ ...DEFAULT_PREFERENCES, voiceCountdown: true });
    await savePreferences({ ...DEFAULT_PREFERENCES, voiceCountdown: false });
    expect(await loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  });

  it('keeps beat ring off until it is stored, and drops a bad style', async () => {
    expect(sanitizePreferences({ voiceCountdown: true }).beatRing).toBe(false);
    expect(sanitizePreferences({ beatRingStyle: 'neon', beatRingSensitivity: 1000, beatRingBpm: 4 }).beatRingStyle).toBe('pulse');
    expect(sanitizePreferences({ beatRingSensitivity: 1000 }).beatRingSensitivity).toBe(100);
    expect(sanitizePreferences({ beatRingBpm: 4 }).beatRingBpm).toBe(40);
    await savePreferences({
      ...DEFAULT_PREFERENCES,
      beatRing: true,
      beatRingStyle: 'equalizer',
      beatRingSensitivity: 70,
      beatRingBpm: 128,
    });
    expect(await loadPreferences()).toMatchObject({
      beatRing: true,
      beatRingStyle: 'equalizer',
      beatRingSensitivity: 70,
      beatRingBpm: 128,
    });
  });

  it('keeps a saved clock zoom and clamps a value that would clip or vanish', async () => {
    expect(sanitizePreferences({}).clockZoom).toBe(1);
    expect(sanitizePreferences({ clockZoom: 0.2 }).clockZoom).toBe(0.6);
    expect(sanitizePreferences({ clockZoom: 9 }).clockZoom).toBe(1.2);
    await savePreferences({ ...DEFAULT_PREFERENCES, clockZoom: 0.8 });
    expect(await AsyncStorage.getItem(PREFERENCES_STORAGE_KEY)).toContain('"clockZoom":0.8');
    expect((await loadPreferences()).clockZoom).toBe(0.8);
  });

  it('leaves holiday animations on until someone turns them off', async () => {
    expect(sanitizePreferences({}).holidayAnimations).toBe(true);
    expect(sanitizePreferences({ holidayAnimations: false }).holidayAnimations).toBe(false);
    await savePreferences({ ...DEFAULT_PREFERENCES, holidayAnimations: false });
    expect(await AsyncStorage.getItem(PREFERENCES_STORAGE_KEY)).toContain('"holidayAnimations":false');
    expect((await loadPreferences()).holidayAnimations).toBe(false);
  });
});