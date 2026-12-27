import { afterEach, describe, expect, it } from 'vitest';

import { getHolidayPreview, setHolidayPreview } from './holidayPreview';

describe('holiday preview', () => {
  afterEach(() => {
    setHolidayPreview(null);
  });

  it('keeps a preview holiday after the launch URL is gone', () => {
    const store = new Map<string, string>();
    (globalThis as { sessionStorage?: Storage }).sessionStorage = {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => {
        store.set(key, value);
      },
      removeItem: (key) => {
        store.delete(key);
      },
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    };
    (globalThis as { window?: { location: { search: string } } }).window = {
      location: { search: '?holidayPreview=halloween' },
    };
    expect(getHolidayPreview()).toBe('halloween');
    (globalThis as { window?: { location: { search: string } } }).window = {
      location: { search: '' },
    };
    expect(getHolidayPreview()).toBe('halloween');
  });
});
