import { describe, expect, it } from 'vitest';

import { parseLogoDataUri, persistLogoUri, persistedLogoUri } from './persistLogoCore';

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
    expect(uri).toBe(persistedLogoUri('file:///data/', 'png'));
    expect(store.files.get(uri)).toEqual(PNG);
  });

  it('copies a cache upload into a durable file that survives deleting the temp path', async () => {
    const store = memory();
    store.files.set('file:///cache/americana-logo-1.png', PNG);
    const uri = await persistLogoUri('file:///cache/americana-logo-1.png', store.deps);
    store.files.delete('file:///cache/americana-logo-1.png');
    expect(uri).toBe('file:///data/americana-gym-logo.png');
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
