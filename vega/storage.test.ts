import { describe, expect, it } from 'vitest';

import { createDurableStorage, storageFileName } from './shims/asyncStorageCore';

describe('Vega durable settings storage', () => {
  it('reads a saved value from the document file when native storage is missing', async () => {
    const files = new Map<string, string>();
    const storage = createDurableStorage({
      native: null,
      readFile: async (key) => files.get(key) ?? null,
      writeFile: async (key, value) => {
        files.set(key, value);
      },
      removeFile: async (key) => {
        files.delete(key);
      },
    });
    await storage.setItem('americana.branding.v1', '{"gymName":"ADG"}');
    expect(await storage.getItem('americana.branding.v1')).toBe('{"gymName":"ADG"}');
    expect(storageFileName('americana.branding.v1')).toBe('americana-kv-americana.branding.v1.json');
  });

  it('still persists when the native module throws', async () => {
    const files = new Map<string, string>();
    const storage = createDurableStorage({
      native: {
        getItem: async () => {
          throw new Error('NativeModule: AsyncStorage is null');
        },
        setItem: async () => {
          throw new Error('NativeModule: AsyncStorage is null');
        },
        removeItem: async () => undefined,
      },
      readFile: async (key) => files.get(key) ?? null,
      writeFile: async (key, value) => {
        files.set(key, value);
      },
      removeFile: async (key) => {
        files.delete(key);
      },
    });
    await storage.setItem('americana.preferences.v1', '{"voiceCountdown":true}');
    expect(await storage.getItem('americana.preferences.v1')).toBe('{"voiceCountdown":true}');
  });
});
