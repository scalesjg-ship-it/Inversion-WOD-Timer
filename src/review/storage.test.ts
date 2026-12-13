import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { REVIEW_STORAGE_KEY, loadReviewRecord, sanitizeReviewRecord, saveReviewRecord } from './storage';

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

const STORED = { firstLaunchAt: 1_700_000_000_000, completedSessions: 2, lastPromptedVersion: '1.0.3' };

describe('review storage', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('reads nothing until a record is saved', async () => {
    expect(await loadReviewRecord()).toBeNull();
    await saveReviewRecord(STORED);
    expect(await AsyncStorage.getItem(REVIEW_STORAGE_KEY)).toContain('"completedSessions":2');
    expect(await loadReviewRecord()).toEqual(STORED);
  });

  it('drops a corrupt blob and a bad session count without losing the clock', () => {
    expect(sanitizeReviewRecord(null)).toBeNull();
    expect(sanitizeReviewRecord({ completedSessions: 3 })).toBeNull();
    expect(sanitizeReviewRecord({ ...STORED, completedSessions: -1, lastPromptedVersion: 4 })).toEqual({
      firstLaunchAt: STORED.firstLaunchAt,
      completedSessions: 0,
      lastPromptedVersion: null,
    });
  });

  it('returns null when the stored text is not JSON', async () => {
    await AsyncStorage.setItem(REVIEW_STORAGE_KEY, '{');
    expect(await loadReviewRecord()).toBeNull();
  });
});
