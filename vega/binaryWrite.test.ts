import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { nativeFilePath, toStandaloneArrayBuffer, writeBinaryFile } from './shims/vegaBinaryWrite';

describe('Vega binary logo writes', () => {
  it('writes the raw bytes through writeArrayBufferAsync', async () => {
    const calls: { uri: string; bytes: number[] }[] = [];
    const writer = {
      writeArrayBufferAsync: async (uri: string, contents: ArrayBuffer) => {
        calls.push({ uri, bytes: Array.from(new Uint8Array(contents)) });
      },
    };
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x80, 0xfe]);
    await writeBinaryFile(writer, 'file:///data/americana-gym-logo.jpg', jpeg);
    expect(calls).toEqual([{ uri: '/data/americana-gym-logo.jpg', bytes: Array.from(jpeg) }]);
  });

  it('writes only the bytes in a view', () => {
    const all = new Uint8Array([1, 2, 3, 4, 5]);
    const view = all.subarray(1, 3);
    expect(Array.from(new Uint8Array(toStandaloneArrayBuffer(view)))).toEqual([2, 3]);
  });

  it('fails instead of falling back to the text write that corrupts logos', async () => {
    await expect(writeBinaryFile(null, '/data/x.png', new Uint8Array([1]))).rejects.toThrow(
      'vega-binary-write-unavailable',
    );
  });

  it('keeps the file scheme handling and avoids base64 writes in the shim', () => {
    expect(nativeFilePath('/data/logo.png')).toBe('/data/logo.png');
    const shim = readFileSync(join(__dirname, 'shims/expo-file-system.ts'), 'utf8');
    expect(shim).toContain('writeBinaryFile(loadNativeBinaryWriter(), uri, bytes)');
    expect(shim).not.toContain('bytesToBase64(bytes)');
    const writeBody = shim.slice(shim.indexOf('async writeBytes'), shim.indexOf('async readBytes'));
    expect(writeBody).not.toContain('base64');
  });
});
