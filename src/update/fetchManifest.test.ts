import { describe, expect, it, vi } from 'vitest';

import { fetchUpdateManifest } from './fetchManifest';

describe('manifest fetch', () => {
  it('does not read the live store file when the simulator test flag is on', async () => {
    const previous = process.env.EXPO_PUBLIC_UPDATE_CHECK_TEST;
    process.env.EXPO_PUBLIC_UPDATE_CHECK_TEST = '1';
    const fetcher = vi.fn(async () => new Response('{}', { status: 200 }));
    try {
      await expect(fetchUpdateManifest(fetcher, 'https://example.test/manifest.json')).resolves.toBeNull();
      expect(fetcher).not.toHaveBeenCalled();
    } finally {
      if (previous == null) delete process.env.EXPO_PUBLIC_UPDATE_CHECK_TEST;
      else process.env.EXPO_PUBLIC_UPDATE_CHECK_TEST = previous;
    }
  });

  it('returns null when the network or the body fails', async () => {
    await expect(fetchUpdateManifest(async () => Promise.reject(new Error('offline')))).resolves.toBeNull();
    await expect(
      fetchUpdateManifest(async () => new Response('nope', { status: 500 })),
    ).resolves.toBeNull();
    await expect(
      fetchUpdateManifest(async () => new Response('{"ios":{}}', { status: 200, headers: { 'Content-Type': 'application/json' } })),
    ).resolves.toBeNull();
  });

  it('returns parsed platform entries', async () => {
    const fetcher = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ios: {
            latestVersion: '1.0.10',
            enabled: true,
            storeUrl: 'https://apps.apple.com/app/id6833266123',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    await expect(fetchUpdateManifest(fetcher, 'https://example.test/manifest.json')).resolves.toEqual({
      ios: {
        latestVersion: '1.0.10',
        enabled: true,
        storeUrl: 'https://apps.apple.com/app/id6833266123',
      },
    });
  });
});
