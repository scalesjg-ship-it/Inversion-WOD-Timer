import * as LegacyFileSystem from '@amazon-devices/expo-file-system';

import { createDurableStorage, storageFileName, type KeyValueStore } from './asyncStorageCore';

type NativeStorage = KeyValueStore & {
  clear?: () => Promise<void>;
};

function loadNative(): NativeStorage | null {
  try {
    // Direct Amazon package import so Metro cannot resolve the web localStorage build.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const loaded = require('@amazon-devices/react-native-async-storage__async-storage') as
      | NativeStorage
      | { default: NativeStorage };
    const storage = 'getItem' in loaded ? loaded : loaded.default;
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') return null;
    return storage;
  } catch {
    return null;
  }
}

type Legacy = {
  documentDirectory?: string | null;
  cacheDirectory?: string | null;
  readAsStringAsync: (uri: string) => Promise<string>;
  writeAsStringAsync: (uri: string, contents: string) => Promise<void>;
  deleteAsync: (uri: string, options?: { idempotent?: boolean }) => Promise<void>;
  getInfoAsync: (uri: string) => Promise<{ exists: boolean }>;
};

const legacy = LegacyFileSystem as unknown as Legacy;

/** Vega native file calls open filesystem paths, not `file://` URIs. */
function nativePath(uri: string): string {
  return uri.startsWith('file://') ? uri.slice('file://'.length) : uri;
}

function documentRoot(): string {
  const root = legacy.documentDirectory || legacy.cacheDirectory || 'file:///data/';
  return root.endsWith('/') ? root : `${root}/`;
}

function fileUri(key: string): string {
  return `${documentRoot()}${storageFileName(key)}`;
}

const storage = createDurableStorage({
  native: loadNative(),
  async readFile(key) {
    const uri = nativePath(fileUri(key));
    const info = await legacy.getInfoAsync(uri);
    if (!info.exists) return null;
    return legacy.readAsStringAsync(uri);
  },
  async writeFile(key, value) {
    await legacy.writeAsStringAsync(nativePath(fileUri(key)), value);
  },
  async removeFile(key) {
    await legacy.deleteAsync(nativePath(fileUri(key)), { idempotent: true });
  },
});

const AsyncStorage = {
  getItem: (key: string) => storage.getItem(key),
  setItem: (key: string, value: string) => storage.setItem(key, value),
  removeItem: (key: string) => storage.removeItem(key),
  async clear() {
    const native = loadNative();
    if (native?.clear) await native.clear();
  },
};

export default AsyncStorage;
