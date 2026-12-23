import * as Crypto from 'expo-crypto';

type RandomArray = Uint8Array;

/**
 * Vega's JS runtime may omit Web Crypto. Pairing and logo tokens need
 * getRandomValues. expo-crypto is the Amazon port already in this build.
 * This file never reads react-native NativeModules.
 */
export function ensureVegaRelayRuntime(): void {
  const root = globalThis as typeof globalThis & {
    crypto?: { getRandomValues?: (array: RandomArray) => RandomArray };
  };
  const current = root.crypto;
  if (current && typeof current.getRandomValues === 'function') return;
  if (typeof Crypto.getRandomValues !== 'function') return;
  const patched = {
    ...(current ?? {}),
    getRandomValues: (array: RandomArray) => Crypto.getRandomValues(array) as RandomArray,
  };
  root.crypto = patched;
}
