import { describe, expect, it } from 'vitest';

import type { PlatformUpdateEntry } from './manifest';
import { updatePlatformId } from './platform';
import { parseUpdateCheckOverride, shouldFetchLiveUpdateManifest } from './testOverrides';
import { dismissedForLatest, isIdleHomePath, shouldShowUpdateBanner } from './visibility';

const entry: PlatformUpdateEntry = {
  latestVersion: '1.0.11',
  latestBuild: '25',
  enabled: true,
  storeUrl: 'https://apps.apple.com/app/id6833266123',
};

describe('update banner visibility', () => {
  it('shows only on idle home screens', () => {
    expect(isIdleHomePath('/')).toBe(true);
    expect(isIdleHomePath('/brand')).toBe(true);
    expect(isIdleHomePath('/help')).toBe(true);
    expect(isIdleHomePath('/remote')).toBe(true);
    expect(isIdleHomePath('/setup')).toBe(false);
    expect(isIdleHomePath('/countdown')).toBe(false);
    expect(isIdleHomePath('/timer')).toBe(false);
    expect(isIdleHomePath('/workout')).toBe(false);
    expect(
      shouldShowUpdateBanner({
        idleHome: false,
        installed: { version: '1.0.10', build: '24' },
        entry,
        dismissedVersion: null,
      }),
    ).toBe(false);
  });

  it('hides as soon as the install is current, with no tap', () => {
    expect(
      shouldShowUpdateBanner({
        idleHome: true,
        installed: { version: '1.0.11', build: '25' },
        entry,
        dismissedVersion: null,
      }),
    ).toBe(false);
    expect(
      shouldShowUpdateBanner({
        idleHome: true,
        installed: { version: '1.0.10', build: '24' },
        entry,
        dismissedVersion: null,
      }),
    ).toBe(true);
  });

  it('hides Later for that latest version and returns when a newer one is published', () => {
    expect(dismissedForLatest('1.0.11', '1.0.11')).toBe(true);
    expect(
      shouldShowUpdateBanner({
        idleHome: true,
        installed: { version: '1.0.10', build: '24' },
        entry,
        dismissedVersion: '1.0.11',
      }),
    ).toBe(false);
    expect(
      shouldShowUpdateBanner({
        idleHome: true,
        installed: { version: '1.0.10', build: '24' },
        entry: { ...entry, latestVersion: '1.0.12' },
        dismissedVersion: '1.0.11',
      }),
    ).toBe(true);
  });

  it('hides a disabled or missing platform entry', () => {
    expect(
      shouldShowUpdateBanner({
        idleHome: true,
        installed: { version: '1.0.10', build: '24' },
        entry: { ...entry, enabled: false },
        dismissedVersion: null,
      }),
    ).toBe(false);
    expect(
      shouldShowUpdateBanner({
        idleHome: true,
        installed: { version: '1.0.10', build: '24' },
        entry: null,
        dismissedVersion: null,
      }),
    ).toBe(false);
  });
});

describe('update platform', () => {
  it('separates Vega from Fire TV even when the Vega build reports fireTv', () => {
    expect(updatePlatformId({ os: 'kepler', tv: true, fireTv: true })).toBe('vega');
    expect(updatePlatformId({ os: 'android', tv: true, fireTv: true })).toBe('firetv');
    expect(updatePlatformId({ os: 'android', tv: true, fireTv: false })).toBe('android');
    expect(updatePlatformId({ os: 'android', tv: false, fireTv: false })).toBe('android');
    expect(updatePlatformId({ os: 'ios', tv: true, fireTv: false })).toBe('tvos');
    expect(updatePlatformId({ os: 'ios', tv: false, fireTv: false })).toBe('ios');
    expect(updatePlatformId({ os: 'web', tv: false, fireTv: false })).toBeNull();
  });
});

describe('simulator update override', () => {
  it('ignores mock query params unless the test flag is on', () => {
    const previous = process.env.EXPO_PUBLIC_UPDATE_CHECK_TEST;
    delete process.env.EXPO_PUBLIC_UPDATE_CHECK_TEST;
    expect(parseUpdateCheckOverride('americana:///?updateInstalled=1.0.0&updateLatest=1.0.99')).toBeNull();
    expect(shouldFetchLiveUpdateManifest()).toBe(true);
    process.env.EXPO_PUBLIC_UPDATE_CHECK_TEST = '1';
    expect(shouldFetchLiveUpdateManifest()).toBe(false);
    expect(parseUpdateCheckOverride('americana:///?updateInstalled=1.0.0&updateLatest=1.0.99')).toEqual({
      installedVersion: '1.0.0',
      latestVersion: '1.0.99',
      installedBuild: undefined,
      latestBuild: undefined,
    });
    if (previous == null) delete process.env.EXPO_PUBLIC_UPDATE_CHECK_TEST;
    else process.env.EXPO_PUBLIC_UPDATE_CHECK_TEST = previous;
  });
});
