import AsyncStorage from '@react-native-async-storage/async-storage';

import { BEAT_SENSITIVITY_DEFAULT, clampBpm, clampSensitivity, isBeatRingStyle, type BeatRingStyle } from '../beat/types';
import { CLOCK_ZOOM_DEFAULT, clampClockZoom } from '../tv/clockZoom';

/** Device preferences. Missing fields stay off so an older install is unchanged. */
export interface AppPreferences {
  voiceCountdown: boolean;
  /** Off until someone turns it on. The microphone is not used while this is off. */
  beatRing: boolean;
  beatRingStyle: BeatRingStyle;
  beatRingSensitivity: number;
  /** 0 until tap tempo or the BPM buttons set one. */
  beatRingBpm: number;
  /** TV clock digit scale. 1 is the fitted size. */
  clockZoom: number;
  /** On unless someone turns it off. Auto holiday animations follow the local date. */
  holidayAnimations: boolean;
}

export const PREFERENCES_STORAGE_KEY = 'americana.preferences.v1';

export const DEFAULT_PREFERENCES: AppPreferences = {
  voiceCountdown: false,
  beatRing: false,
  beatRingStyle: 'pulse',
  beatRingSensitivity: BEAT_SENSITIVITY_DEFAULT,
  beatRingBpm: 0,
  clockZoom: CLOCK_ZOOM_DEFAULT,
  holidayAnimations: true,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function sanitizePreferences(value: unknown): AppPreferences {
  const raw = isRecord(value) ? value : {};
  const sensitivity = typeof raw.beatRingSensitivity === 'number' ? clampSensitivity(raw.beatRingSensitivity) : BEAT_SENSITIVITY_DEFAULT;
  const bpm = typeof raw.beatRingBpm === 'number' ? clampBpm(raw.beatRingBpm) : 0;
  return {
    voiceCountdown: raw.voiceCountdown === true,
    beatRing: raw.beatRing === true,
    beatRingStyle: isBeatRingStyle(raw.beatRingStyle) ? raw.beatRingStyle : 'pulse',
    beatRingSensitivity: sensitivity,
    beatRingBpm: bpm,
    clockZoom: raw.clockZoom === undefined ? CLOCK_ZOOM_DEFAULT : clampClockZoom(raw.clockZoom),
    holidayAnimations: raw.holidayAnimations !== false,
  };
}

export async function loadPreferences(): Promise<AppPreferences> {
  try {
    const raw = await AsyncStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    return sanitizePreferences(JSON.parse(raw) as unknown);
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export async function savePreferences(preferences: AppPreferences): Promise<void> {
  await AsyncStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(sanitizePreferences(preferences)));
}
