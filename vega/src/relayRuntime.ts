import * as Crypto from 'expo-crypto';

/**
 * Vega's JS runtime may omit Web Crypto. Pairing and logo tokens need
 * getRandomValues. expo-crypto is the Amazon port already in this build.
 * This file never reads react-native NativeModules.
 */
export function ensureVegaRelayRuntime(): void {
  const root = globalThis as unknown as {
    crypto?: {
      getRandomValues?: <T extends ArrayBufferView | null>(array: T) => T;
    };
  };
  const current = root.crypto;
  if (current && typeof current.getRandomValues === 'function') return;
  if (typeof Crypto.getRandomValues !== 'function') return;
  root.crypto = {
    ...(current ?? {}),
    getRandomValues: <T extends ArrayBufferView | null>(array: T): T => {
      if (array instanceof Uint8Array) {
        return Crypto.getRandomValues(array) as unknown as T;
      }
      if (array && ArrayBuffer.isView(array)) {
        const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
        Crypto.getRandomValues(bytes);
      }
      return array;
    },
  };
}
