import { describe, expect, it } from 'vitest';

import { VEGA_LOGO_UPLOAD_UNAVAILABLE } from '../src/branding/lan/useLogoReceiver.kepler';
import { packagedCuePath, stripFileScheme } from '../src/audio/cueAssets';
import { activateKeepAwakeAsync, deactivateKeepAwake } from './shims/expo-keep-awake';
import { impactAsync } from './shims/expo-haptics';
import { bytesToBase64, createFileSystem, type FileSystemBackend } from './shims/fileSystemCore';
import tcp from './shims/react-native-tcp-socket';

function memoryBackend(): FileSystemBackend & { files: Map<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>();
  return {
    files,
    cacheDirectory: 'file:///cache/',
    async download(_url, destination) {
      const bytes = new TextEncoder().encode('logo');
      files.set(destination, bytes);
      return { exists: true, size: bytes.byteLength };
    },
    async info(uri) {
      const bytes = files.get(uri);
      return { exists: bytes != null, size: bytes?.byteLength ?? 0 };
    },
    async writeBytes(uri, bytes) {
      files.set(uri, bytes);
    },
    async remove(uri) {
      files.delete(uri);
    },
  };
}

describe('Vega adapters', () => {
  it('downloads an https logo into the cache with the File API the app already calls', async () => {
    const backend = memoryBackend();
    const { File, Paths } = createFileSystem(backend);
    const destination = new File(Paths.cache, 'gym-logo.img');
    const file = await File.downloadFileAsync('https://example.com/logo.png', destination, { idempotent: true });
    expect(file.exists).toBe(true);
    expect(file.size).toBe(4);
    expect(file.uri).toBe('file:///cache/gym-logo.img');
  });

  it('writes and deletes a temporary logo upload', async () => {
    const backend = memoryBackend();
    const { File, Paths } = createFileSystem(backend);
    const file = new File(Paths.cache, 'upload.png');
    file.create({ overwrite: true });
    await file.write(new Uint8Array([1, 2, 3]));
    expect(backend.files.get(file.uri)).toEqual(new Uint8Array([1, 2, 3]));
    file.delete();
    expect(file.exists).toBe(false);
  });

  it('encodes logo bytes for the Vega file-system port', () => {
    expect(bytesToBase64(new Uint8Array([77, 97, 110]))).toBe('TWFu');
  });

  it('points cue playback at the packaged WAV files', () => {
    expect(packagedCuePath('tick')).toBe('/pkg/assets/raw/tick.wav');
    expect(packagedCuePath('part')).toBe('/pkg/assets/raw/part.wav');
    expect(stripFileScheme('file:///pkg/assets/raw/tick.wav')).toBe('/pkg/assets/raw/tick.wav');
  });

  it('keeps keep-awake and haptics as no-ops', async () => {
    await expect(activateKeepAwakeAsync()).resolves.toBeUndefined();
    expect(() => deactivateKeepAwake()).not.toThrow();
    await expect(impactAsync('light')).resolves.toBeUndefined();
  });

  it('reports the Wi-Fi logo upload and TCP server as unavailable', () => {
    expect(VEGA_LOGO_UPLOAD_UNAVAILABLE).toContain('https image link');
    expect(() => tcp.createServer()).toThrow(/not available/);
  });
});
