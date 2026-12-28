/**
 * Binary file writes for Vega OS.
 *
 * The Vega port of expo-file-system does not follow Expo's base64 contract.
 * Its native `writeAsStringAsync(uri, contents, { encoding: 'base64' })`
 * base64-ENCODES `contents` and writes that text (ExponentFileSystem.cpp),
 * so writing base64 image bytes with `encoding: 'base64'` leaves base64 text
 * of base64 text on disk. React Native Image cannot decode that, so a saved
 * logo never paints.
 *
 * The same native module registers `writeArrayBufferAsync`, which writes the
 * bytes unchanged, but the port's JS wrapper does not export it. Reach the
 * turbo module directly.
 */

export type NativeBinaryWriter = {
  writeArrayBufferAsync?: (fileUri: string, contents: ArrayBuffer) => Promise<void>;
};

export const VEGA_FILE_SYSTEM_TURBO_MODULE = 'ExponentFileSystemAppTM';

/** Strip a `file://` scheme so the path matches what the native calls open. */
export function nativeFilePath(uri: string): string {
  return uri.startsWith('file://') ? uri.slice('file://'.length) : uri;
}

/** Copy into a standalone ArrayBuffer so views into larger buffers write only their own bytes. */
export function toStandaloneArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export async function writeBinaryFile(
  writer: NativeBinaryWriter | null,
  uri: string,
  bytes: Uint8Array,
): Promise<void> {
  if (!writer || typeof writer.writeArrayBufferAsync !== 'function') {
    throw new Error('vega-binary-write-unavailable');
  }
  await writer.writeArrayBufferAsync(nativeFilePath(uri), toStandaloneArrayBuffer(bytes));
}

export function loadNativeBinaryWriter(): NativeBinaryWriter | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const registry = require('@amazon-devices/keplerscript-turbomodule-api') as {
      TurboModuleRegistry?: { get?: (name: string) => NativeBinaryWriter | null };
    };
    return registry.TurboModuleRegistry?.get?.(VEGA_FILE_SYSTEM_TURBO_MODULE) ?? null;
  } catch {
    return null;
  }
}
