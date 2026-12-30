import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UPDATE_DISMISS_STORAGE_KEY, dismissUpdate, loadDismissedUpdates, sanitizeDismissed } from './dismiss';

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

describe('dismiss per latest version', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('stores Later against the platform and the version that was showing', async () => {
    expect(sanitizeDismissed({ ios: '1.0.11', watch: '1.0.11', android: 9 })).toEqual({ ios: '1.0.11' });
    expect(await loadDismissedUpdates()).toEqual({});
    await dismissUpdate('ios', '1.0.11');
    expect(await loadDismissedUpdates()).toEqual({ ios: '1.0.11' });
    expect(await AsyncStorage.getItem(UPDATE_DISMISS_STORAGE_KEY)).toContain('"ios":"1.0.11"');
    await dismissUpdate('tvos', '1.0.11');
    expect(await loadDismissedUpdates()).toEqual({ ios: '1.0.11', tvos: '1.0.11' });
  });
});
