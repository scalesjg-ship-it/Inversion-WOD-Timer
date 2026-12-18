import { describe, expect, it } from 'vitest';

import {
  brandingWithoutLogo,
  migrateDocument,
  readThrough,
  writeThrough,
  type StringStore,
} from './durable';

function memory(seed: Record<string, string> = {}): StringStore & { dump(): Record<string, string> } {
  const data = new Map(Object.entries(seed));
  return {
    async getItem(key) {
      return data.has(key) ? (data.get(key) ?? null) : null;
    },
    async setItem(key, value) {
      data.set(key, value);
    },
    async removeItem(key) {
      data.delete(key);
    },
    dump() {
      return Object.fromEntries(data);
    },
  };
}

const KEY = 'americana.branding.v1';
const saved = JSON.stringify({ gymName: 'Northside', workColor: '#112233', logoUri: 'data:image/png;base64,AAAA' });

describe('document storage adapter', () => {
  it('keeps AsyncStorage on a phone and does not touch defaults', async () => {
    const asyncStore = memory();
    const defaults = memory();
    await writeThrough(KEY, saved, false, asyncStore, defaults);
    expect(asyncStore.dump()).toEqual({ [KEY]: saved });
    expect(defaults.dump()).toEqual({});
    expect(await readThrough(KEY, false, asyncStore, defaults)).toBe(saved);
    expect(defaults.dump()).toEqual({});
  });

  it('writes Apple TV documents to defaults and leaves AsyncStorage unused', async () => {
    const asyncStore = memory();
    const defaults = memory();
    await writeThrough(KEY, saved, true, asyncStore, defaults, brandingWithoutLogo);
    expect(asyncStore.dump()).toEqual({});
    const stored = defaults.dump()[KEY] ?? '';
    expect(JSON.parse(stored)).toMatchObject({ gymName: 'Northside', workColor: '#112233', logoUri: null });
    expect(stored).not.toContain('base64');
    expect(await readThrough(KEY, true, asyncStore, defaults, brandingWithoutLogo)).toBe(stored);
  });
});

describe('tvOS document migration', () => {
  it('copies a caches document, checks the read-back, then removes the caches copy', async () => {
    const asyncStore = memory({ [KEY]: saved });
    const defaults = memory();
    const first = await migrateDocument(KEY, asyncStore, defaults, brandingWithoutLogo);
    expect(first).toEqual({ status: 'copied' });
    expect(asyncStore.dump()).toEqual({});
    const stored = JSON.parse(defaults.dump()[KEY] ?? '') as { gymName: string; logoUri: string | null };
    expect(stored.gymName).toBe('Northside');
    expect(stored.logoUri).toBeNull();

    const second = await migrateDocument(KEY, asyncStore, defaults, brandingWithoutLogo);
    expect(second.status).toBe('already');
    expect(defaults.dump()[KEY]).toContain('Northside');
  });

  it('does not replace a document that was already migrated', async () => {
    const newer = JSON.stringify({ gymName: 'Updated', logoUri: null });
    const asyncStore = memory({ [KEY]: saved });
    const defaults = memory({ [KEY]: newer });
    const result = await migrateDocument(KEY, asyncStore, defaults, brandingWithoutLogo);
    expect(result.status).toBe('already');
    expect(defaults.dump()[KEY]).toBe(newer);
    expect(asyncStore.dump()).toEqual({});
  });

  it('leaves the caches copy in place when the new copy cannot be read back', async () => {
    const asyncStore = memory({ [KEY]: saved });
    const defaults = memory();
    defaults.getItem = async () => null;
    const result = await migrateDocument(KEY, asyncStore, defaults, brandingWithoutLogo);
    expect(result).toEqual({ status: 'kept-source', reason: 'mismatch' });
    expect(asyncStore.dump()[KEY]).toBe(saved);
  });

  it('leaves the caches copy in place when the write fails', async () => {
    const asyncStore = memory({ [KEY]: saved });
    const defaults = memory();
    defaults.setItem = async () => {
      throw new Error('defaults full');
    };
    const result = await migrateDocument(KEY, asyncStore, defaults, brandingWithoutLogo);
    expect(result).toEqual({ status: 'kept-source', reason: 'unreadable' });
    expect(asyncStore.dump()[KEY]).toBe(saved);
  });

  it('is a no-op when nothing was stored', async () => {
    const asyncStore = memory();
    const defaults = memory();
    expect(await migrateDocument(KEY, asyncStore, defaults)).toEqual({ status: 'empty' });
    expect(defaults.dump()).toEqual({});
  });
});
