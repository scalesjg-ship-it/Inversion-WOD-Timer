import { describe, expect, it } from 'vitest';

import { isInstalledOutdated } from './compare';
import type { PlatformUpdateEntry } from './manifest';
import { applyLatestOverride, resolveUpdateEntry } from './offer';

const liveTvos: PlatformUpdateEntry = {
  latestVersion: '1.0.11',
  latestBuild: '47',
  enabled: true,
  storeUrl: 'https://apps.apple.com/app/id6833266123',
};

describe('mock update offer', () => {
  it('drops a live latestBuild when the mock names only a version', () => {
    const mocked = applyLatestOverride(liveTvos, {
      installedVersion: '1.0.99',
      latestVersion: '1.0.99',
    });
    expect(mocked.latestVersion).toBe('1.0.99');
    expect(mocked.latestBuild).toBeUndefined();
    expect(isInstalledOutdated({ version: '1.0.99', build: '31' }, mocked)).toBe(false);
  });

  it('keeps a live install outdated when the mock latest is newer', () => {
    const entry = resolveUpdateEntry('tvos', liveTvos, {
      installedVersion: '1.0.0',
      latestVersion: '1.0.99',
    });
    expect(entry?.latestVersion).toBe('1.0.99');
    expect(isInstalledOutdated({ version: '1.0.0', build: '31' }, entry!)).toBe(true);
  });

  it('builds a synthetic entry from the mock URL when nothing was fetched', () => {
    const entry = resolveUpdateEntry('tvos', null, {
      installedVersion: '1.0.0',
      latestVersion: '1.0.99',
    });
    expect(entry).toMatchObject({
      latestVersion: '1.0.99',
      enabled: true,
    });
    expect(entry?.latestBuild).toBeUndefined();
    expect(isInstalledOutdated({ version: '1.0.0', build: '1' }, entry!)).toBe(true);
    expect(
      isInstalledOutdated(
        { version: '1.0.99', build: '1' },
        resolveUpdateEntry('ios', null, { installedVersion: '1.0.99', latestVersion: '1.0.99' })!,
      ),
    ).toBe(false);
  });

  it('leaves the fetched entry alone when there is no mock', () => {
    expect(resolveUpdateEntry('tvos', liveTvos, null)).toEqual(liveTvos);
    expect(resolveUpdateEntry('tvos', null, null)).toBeNull();
  });
});
