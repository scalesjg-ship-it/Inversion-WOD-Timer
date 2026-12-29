import { describe, expect, it } from 'vitest';

import { parseLogoDataUri, persistLogoUri, persistedLogoUri, recoverTextEncodedImage } from './persistLogoCore';

const PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
]);

function memory() {
  const files = new Map<string, Uint8Array>();
  return {
    files,
    deps: {
      documentDir: 'file:///data/',
      readFile: async (uri: string) => {
        const bytes = files.get(uri);
        if (!bytes) throw new Error('missing');
        return bytes;
      },
      writeFile: async (uri: string, bytes: Uint8Array) => {
        files.set(uri, bytes);
      },
    },
  };
}

describe('durable gym logo files', () => {
  it('writes a data URI into the document directory instead of leaving a temp path', async () => {
    const store = memory();
    const data = `data:image/png;base64,${btoa(String.fromCharCode(...PNG))}`;
    const uri = await persistLogoUri(data, store.deps);
    expect(uri).toMatch(/^file:\/\/\/data\/americana-gym-logo-\d+\.png$/);
    expect(store.files.get(uri)).toEqual(PNG);
  });

  it('copies a cache upload into a durable file that survives deleting the temp path', async () => {
    const store = memory();
    store.files.set('file:///cache/americana-logo-1.png', PNG);
    const uri = await persistLogoUri('file:///cache/americana-logo-1.png', store.deps);
    store.files.delete('file:///cache/americana-logo-1.png');
    expect(uri).toMatch(/^file:\/\/\/data\/americana-gym-logo-\d+\.png$/);
    expect(store.files.get(uri)).toEqual(PNG);
    expect(await persistLogoUri(uri, store.deps)).toBe(uri);
  });
});

describe('saved logo data URIs', () => {
  it('still reads a data URI used by older installs', () => {
    const data = `data:image/png;base64,${btoa(String.fromCharCode(...PNG))}`;
    expect(parseLogoDataUri(data)).toEqual({ mime: 'png', bytes: PNG });
  });
});

function b64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function ascii(text: string): Uint8Array {
  return Uint8Array.from(text, (ch) => ch.charCodeAt(0));
}

describe('logos saved by the Vega base64 write bug', () => {
  const twice = ascii(b64(ascii(b64(PNG))));
  const once = ascii(b64(PNG));

  it('decodes a logo that was base64-encoded twice', () => {
    expect(recoverTextEncodedImage(twice)).toEqual(PNG);
  });

  it('decodes a logo that was base64-encoded once', () => {
    expect(recoverTextEncodedImage(once)).toEqual(PNG);
  });

  it('leaves a real image and unrelated text alone', () => {
    expect(recoverTextEncodedImage(PNG)).toBeNull();
    expect(recoverTextEncodedImage(ascii('this is not base64 image data at all, really!'))).toBeNull();
  });

  it('rewrites a corrupted saved logo file in place on load', async () => {
    const store = memory();
    const uri = persistedLogoUri('file:///data/', 'png');
    store.files.set(uri, twice);
    await expect(persistLogoUri(uri, store.deps)).resolves.toBe(uri);
    expect(store.files.get(uri)).toEqual(PNG);
  });

  it('keeps the saved URI when the corrupted file cannot be read', async () => {
    const store = memory();
    const uri = persistedLogoUri('file:///data/', 'png');
    await expect(persistLogoUri(uri, store.deps)).resolves.toBe(uri);
  });
});

describe('replacing a saved logo', () => {
  it('stores each new logo under a new file name so the image view reloads it', async () => {
    const store = memory();
    store.files.set('file:///cache/one.png', PNG);
    store.files.set('file:///cache/two.png', PNG);
    const first = await persistLogoUri('file:///cache/one.png', store.deps);
    await new Promise((resolve) => setTimeout(resolve, 2));
    const second = await persistLogoUri('file:///cache/two.png', store.deps);
    expect(second).not.toBe(first);
    expect(await persistLogoUri(second, store.deps)).toBe(second);
  });
});
