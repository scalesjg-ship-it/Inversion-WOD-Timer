import AsyncStorage from '@react-native-async-storage/async-storage';

import { readThrough, writeThrough, type StringStore } from './durable';

interface NativeDocuments {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const asyncStore: StringStore = {
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: (key) => AsyncStorage.removeItem(key),
};

let native: NativeDocuments | null | undefined;

function loadNative(): NativeDocuments | null {
  if (native !== undefined) return native;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expo = require('expo') as { requireOptionalNativeModule?: (name: string) => NativeDocuments | null };
    native = expo.requireOptionalNativeModule?.('TvDocuments') ?? null;
  } catch {
    native = null;
  }
  return native;
}

function defaultsStore(): StringStore | null {
  const current = loadNative();
  if (!current) return null;
  return {
    async getItem(key) {
      return current.getItem(key);
    },
    async setItem(key, value) {
      current.setItem(key, value);
    },
    async removeItem(key) {
      current.removeItem(key);
    },
  };
}

/** True on Apple TV. A missing react-native module, as in unit tests, is a phone. */
export function isAppleTv(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const reactNative = require('react-native') as { Platform?: { isTV?: boolean } };
    return reactNative.Platform?.isTV === true;
  } catch {
    return false;
  }
}

/**
 * Read a small document. On Apple TV this migrates the AsyncStorage copy into
 * NSUserDefaults once, and only after that copy reads back.
 */
export async function readDocument(key: string, prepare?: (raw: string) => string): Promise<string | null> {
  const tv = isAppleTv();
  const defaults = tv ? defaultsStore() : null;
  if (!tv || !defaults) return asyncStore.getItem(key);
  return readThrough(key, true, asyncStore, defaults, prepare);
}

/** Write a small document. Apple TV writes defaults only, never the caches copy. */
export async function writeDocument(key: string, value: string, prepare?: (raw: string) => string): Promise<void> {
  const tv = isAppleTv();
  const defaults = tv ? defaultsStore() : null;
  if (!tv || !defaults) {
    await asyncStore.setItem(key, value);
    return;
  }
  await writeThrough(key, value, true, asyncStore, defaults, prepare);
}
