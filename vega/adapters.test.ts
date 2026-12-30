import { describe, expect, it } from 'vitest';

import { packagedCuePath, stripFileScheme } from '../src/audio/cueAssets';
import { impactAsync } from './shims/expo-haptics';
import { createKeepAwakeController } from './shims/keepAwakeCore';
import { base64ToBytes, bytesToBase64, createFileSystem, type FileSystemBackend } from './shims/fileSystemCore';
import tcp from './shims/react-native-tcp-socket';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vegaLanServer from '../src/branding/lan/lanServer.kepler';
import * as expoModulesCoreShim from './shims/expo-modules-core';

function memoryBackend(): FileSystemBackend & { files: Map<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>();
  return {
    files,
    cacheDirectory: 'file:///cache/',
    documentDirectory: 'file:///data/',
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
    async readBytes(uri) {
      const bytes = files.get(uri);
      if (!bytes) throw new Error('missing');
      return bytes;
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
    expect(Array.from(base64ToBytes('TWFu'))).toEqual([77, 97, 110]);
  });

  it('keeps a durable document directory for saved logos and settings', () => {
    const backend = memoryBackend();
    const { Paths } = createFileSystem(backend);
    expect(Paths.document).toBe('file:///data/');
    expect(Paths.cache).toBe('file:///cache/');
  });

  it('points cue playback at the packaged WAV files', () => {
    expect(packagedCuePath('tick')).toBe('/pkg/assets/raw/tick.wav');
    expect(packagedCuePath('part')).toBe('/pkg/assets/raw/part.wav');
    expect(stripFileScheme('file:///pkg/assets/raw/tick.wav')).toBe('/pkg/assets/raw/tick.wav');
  });

  it('keeps haptics as a no-op and wires Vega keep-awake to a silent playback session', async () => {
    await expect(impactAsync('light')).resolves.toBeUndefined();
    const source = readFileSync(join(__dirname, 'shims/expo-keep-awake.ts'), 'utf8');
    expect(source).toContain('AudioPlayer');
    expect(source).toContain('silence.wav');
    expect(source).toContain('loop = true');
    expect(source).not.toContain('setMediaControlFocus');
    expect(readFileSync(join(__dirname, 'assets/raw/silence.wav')).byteLength).toBeGreaterThan(1000);
  });

  it('reports the Wi-Fi logo upload and TCP server as unavailable', () => {
    expect(readFileSync(join(__dirname, '../src/branding/lan/useLogoReceiver.kepler.ts'), 'utf8')).toContain(
      'https image link',
    );
    expect(() => tcp.createServer()).toThrow(/not available/);
  });

  it('asks Vega for the on-screen keyboard and remote-key services', () => {
    const manifest = readFileSync(join(__dirname, 'manifest.toml'), 'utf8');
    expect(manifest).toContain('com.amazon.inputmethod.service');
    expect(manifest).toContain('com.amazon.inputd.service');
    expect(manifest).toContain('com.amazon.kepler.os_messages@IOsMessageModule');
    expect(manifest).toContain('com.amazon.media.playersession.service');
    expect(manifest).toContain('com.amazon.audio.stream');
  });

  it('reads pairing keys from the Vega build environment and never hardcodes them', () => {
    const source = readFileSync(join(__dirname, 'shims/expo-constants.ts'), 'utf8');
    expect(source).toContain('process.env.SUPABASE_URL');
    expect(source).toContain('process.env.SUPABASE_ANON_KEY');
    expect(source).toContain('process.env.LOGO_UPLOAD_ORIGIN');
    expect(source).not.toMatch(/supabase\.co/);
    expect(readFileSync(join(__dirname, 'babel.config.js'), 'utf8')).toContain('SUPABASE_URL');
  });

  it('never reads react-native NativeModules from the Vega LAN server', async () => {
    const source = readFileSync(join(__dirname, '../src/branding/lan/lanServer.kepler.ts'), 'utf8');
    expect(source).not.toMatch(/from 'react-native'/);
    await expect(vegaLanServer.loadTcpSocket()).rejects.toBeInstanceOf(vegaLanServer.LanListenerUnavailableError);
    await expect(vegaLanServer.readRouteLanAddress()).rejects.toBeInstanceOf(vegaLanServer.LanListenerUnavailableError);
  });

  it('returns Promises from keep-awake so the timer can chain .catch() when it stops', async () => {
    // Regression: a non-Promise deactivateKeepAwake crashed Pause, Finish, Reset, and Back on Vega.
    const controller = createKeepAwakeController({
      start: async () => undefined,
      stop: async () => undefined,
    });
    const activate = controller.activate('timer');
    const deactivate = controller.deactivate('timer');
    expect(activate).toBeInstanceOf(Promise);
    expect(deactivate).toBeInstanceOf(Promise);
    expect(() => activate.catch(() => undefined)).not.toThrow();
    expect(() => deactivate.catch(() => undefined)).not.toThrow();
    await expect(activate).resolves.toBeUndefined();
    await expect(deactivate).resolves.toBeUndefined();
    const source = readFileSync(join(__dirname, 'shims/expo-keep-awake.ts'), 'utf8');
    expect(source).toContain('export async function activateKeepAwakeAsync');
    expect(source).toContain('export function deactivateKeepAwake');
    expect(source).toContain('return controller.deactivate(tag)');
  });

  it('holds the TV screen awake from the root layout while the app is active', () => {
    const layout = readFileSync(join(__dirname, '../app/_layout.tsx'), 'utf8');
    expect(layout).toContain('<TvKeepAwake />');
    const keep = readFileSync(join(__dirname, '../src/tv/TvKeepAwake.tsx'), 'utf8');
    expect(keep).toContain('americana-tv');
    expect(keep).toContain('Platform.isTV');
  });

  it('keeps the Vega timer clock, logo page, and text-field ring on the fixed paths', () => {
    const timer = readFileSync(join(__dirname, '../app/timer.tsx'), 'utf8');
    const clock = timer.slice(timer.indexOf('testID="timer-clock"') - 280, timer.indexOf('testID="timer-clock"') + 40);
    expect(clock).toContain('adjustsFontSizeToFit={!tv}');
    const logoPage = readFileSync(join(__dirname, '../site/logo.js'), 'utf8');
    expect(logoPage).toContain('heartbeat');
    expect(logoPage).toContain('ensureJoined');
    expect(logoPage).toContain('onclose');
    const field = readFileSync(join(__dirname, '../src/components/TvFocus.tsx'), 'utf8');
    expect(field).toContain('Vega insets a native TextInput border');
    const settings = readFileSync(join(__dirname, '../src/components/TvSettings.tsx'), 'utf8');
    expect(settings).toContain('GYM_NAME_SAVE_MS');
    expect(settings).toContain('onBlur={commitBrandName}');
  });

  it('resolves Amazon packages from the Vega project, not the phone package', () => {
    const tsconfig = readFileSync(join(__dirname, 'tsconfig.json'), 'utf8');
    expect(tsconfig).toContain('@amazon-devices/react-native-w3cmedia');
    expect(tsconfig).toContain('@amazon-devices/react-native-kepler');
    expect(tsconfig).toContain('./node_modules/@amazon-devices/react-native-w3cmedia');
    expect(tsconfig).toContain('./node_modules/@amazon-devices/react-native-kepler');
    const rootPackage = readFileSync(join(__dirname, '../package.json'), 'utf8');
    expect(rootPackage).not.toContain('@amazon-devices/');
  });

  it('keeps upstream expo-modules-core (NativeModulesProxy) out of the Vega bundle', () => {
    const source = readFileSync(join(__dirname, 'shims/expo-modules-core.ts'), 'utf8');
    expect(source).not.toMatch(/from 'react-native'/);
    expect(readFileSync(join(__dirname, 'metro.config.js'), 'utf8')).toContain(
      "'expo-modules-core': path.resolve(projectRoot, 'shims/expo-modules-core.ts')",
    );
    expect(readFileSync(join(__dirname, 'metro.config.js'), 'utf8')).toContain(
      "'@react-native-async-storage/async-storage': path.resolve(projectRoot, 'shims/async-storage.ts')",
    );
    expect(readFileSync(join(__dirname, 'metro.config.js'), 'utf8')).toContain('preferNativePlatform: true');
    expect(typeof expoModulesCoreShim.UnavailabilityError).toBe('function');
    expect(expoModulesCoreShim.uuid.v4()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
