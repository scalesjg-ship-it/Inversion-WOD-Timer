export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface DurableStorageBackend {
  native: KeyValueStore | null;
  readFile(key: string): Promise<string | null>;
  writeFile(key: string, value: string): Promise<void>;
  removeFile(key: string): Promise<void>;
}

/**
 * Vega settings have to survive an app restart even when the AsyncStorage
 * TurboModule is missing or Metro resolved the web localStorage build.
 * Native storage is tried first; a document file is the durable fallback.
 */
export function createDurableStorage(backend: DurableStorageBackend): KeyValueStore {
  return {
    async getItem(key) {
      if (backend.native) {
        try {
          const value = await backend.native.getItem(key);
          if (value != null) return value;
        } catch {
          // Fall through to the document file.
        }
      }
      try {
        return await backend.readFile(key);
      } catch {
        return null;
      }
    },
    async setItem(key, value) {
      let nativeOk = false;
      if (backend.native) {
        try {
          await backend.native.setItem(key, value);
          nativeOk = true;
        } catch {
          nativeOk = false;
        }
      }
      try {
        await backend.writeFile(key, value);
      } catch (error) {
        if (!nativeOk) throw error;
      }
    },
    async removeItem(key) {
      if (backend.native) {
        try {
          await backend.native.removeItem(key);
        } catch {
          // File removal still runs.
        }
      }
      await backend.removeFile(key);
    },
  };
}

export function storageFileName(key: string): string {
  return `americana-kv-${key.replace(/[^A-Za-z0-9._-]+/g, '_')}.json`;
}
