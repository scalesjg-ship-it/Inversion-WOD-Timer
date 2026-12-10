import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  MAX_PHONE_TVS,
  PHONE_PAIRING_STORAGE_KEY,
  PHONE_TVS_STORAGE_KEY,
  loadPhoneTvs,
  parsePhoneTvList,
  savePhoneTvs,
} from './storage';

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
      multiRemove: async (keys: string[]) => {
        for (const key of keys) memory.delete(key);
      },
      clear: async () => {
        memory.clear();
      },
    },
  };
});

const SECRET = 'ab'.repeat(32);

function tv(index: number, name?: string) {
  const hex = index.toString(16).padStart(2, '0');
  return {
    pairingId: hex.repeat(16),
    secret: SECRET,
    pairedAt: 1_000 + index,
    lan: `192.168.1.${index}:47820`,
    ...(name ? { name } : {}),
  };
}

describe('phone TV list', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('reads a list and drops a bad or repeated record', () => {
    const first = tv(1);
    const parsed = parsePhoneTvList([first, { ...first }, { pairingId: 'nope' }, tv(2, '  Northside  ')]);
    expect(parsed).toEqual([first, { ...tv(2), name: 'Northside' }]);
    expect(parsePhoneTvList({ ...tv(4), name: '' })).toEqual([tv(4)]);
  });

  it('moves a single saved pairing into the list', async () => {
    const legacy = tv(3, 'Gym');
    await AsyncStorage.setItem(PHONE_PAIRING_STORAGE_KEY, JSON.stringify(legacy));
    expect(await loadPhoneTvs()).toEqual([legacy]);
    expect(await AsyncStorage.getItem(PHONE_PAIRING_STORAGE_KEY)).toBeNull();
    expect(JSON.parse((await AsyncStorage.getItem(PHONE_TVS_STORAGE_KEY)) ?? '[]')).toEqual([legacy]);
    await savePhoneTvs([legacy, tv(5)]);
    expect(await loadPhoneTvs()).toHaveLength(2);
  });

  it('keeps at most the first six', () => {
    const many = Array.from({ length: 8 }, (_, index) => tv(index + 1));
    expect(parsePhoneTvList(many)).toHaveLength(MAX_PHONE_TVS);
    expect(parsePhoneTvList(many)[0]?.pairingId).toBe(tv(1).pairingId);
  });
});
