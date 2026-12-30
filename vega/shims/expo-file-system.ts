import * as LegacyFileSystem from '@amazon-devices/expo-file-system';

import { base64ToBytes, createFileSystem, type FileSystemBackend } from './fileSystemCore';
import { loadNativeBinaryWriter, nativeFilePath, writeBinaryFile } from './vegaBinaryWrite';

type Legacy = {
  cacheDirectory?: string | null;
  documentDirectory?: string | null;
  downloadAsync: (url: string, fileUri: string) => Promise<{ uri: string; status?: number }>;
  getInfoAsync: (uri: string) => Promise<{ exists: boolean; size?: number }>;
  writeAsStringAsync: (uri: string, contents: string, options?: { encoding?: string }) => Promise<void>;
  readAsStringAsync: (uri: string, options?: { encoding?: string }) => Promise<string>;
  deleteAsync: (uri: string, options?: { idempotent?: boolean }) => Promise<void>;
};

const legacy = LegacyFileSystem as unknown as Legacy;

const backend: FileSystemBackend = {
  cacheDirectory: legacy.cacheDirectory || legacy.documentDirectory || 'file:///cache/',
  documentDirectory: legacy.documentDirectory || legacy.cacheDirectory || 'file:///data/',
  async download(url, destination) {
    const path = nativeFilePath(destination);
    const result = await legacy.downloadAsync(url, path);
    const info = await legacy.getInfoAsync(nativeFilePath(result.uri || path));
    return { exists: info.exists === true, size: typeof info.size === 'number' ? info.size : 0 };
  },
  async info(uri) {
    const info = await legacy.getInfoAsync(nativeFilePath(uri));
    return { exists: info.exists === true, size: typeof info.size === 'number' ? info.size : 0 };
  },
  async writeBytes(uri, bytes) {
    // The Vega port re-encodes encoded text writes, so write raw bytes instead.
    await writeBinaryFile(loadNativeBinaryWriter(), uri, bytes);
  },
  async readBytes(uri) {
    const encoded = await legacy.readAsStringAsync(nativeFilePath(uri), { encoding: 'base64' });
    return base64ToBytes(encoded);
  },
  async remove(uri) {
    await legacy.deleteAsync(nativeFilePath(uri), { idempotent: true });
  },
};

const api = createFileSystem(backend);

export const File = api.File;
export const Paths = api.Paths;
