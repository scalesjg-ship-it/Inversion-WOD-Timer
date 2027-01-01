import { describe, expect, it } from 'vitest';

import seed from '../../store/update-manifest.json';

import { isInstalledOutdated } from './compare';
import { parsePlatformEntry, parseUpdateManifest } from './manifest';

describe('update manifest', () => {
  it('parses the committed seed and keeps current installs quiet', () => {
    const manifest = parseUpdateManifest(seed);
    expect(manifest?.ios?.latestVersion).toBe('1.0.11');
    expect(manifest?.tvos?.latestVersion).toBe('1.0.12');
    expect(manifest?.android?.latestVersion).toBe('1.0.9');
    expect(manifest?.firetv?.latestVersion).toBe('1.0.9');
    expect(manifest?.vega?.latestVersion).toBe('1.0.7');
    expect(manifest?.ios?.storeUrl).toContain('6833266123');
    expect(manifest?.tvos?.storeUrl).toContain('6833266123');
    expect(manifest?.android?.storeUrl).toContain('com.garrettscales.americana');
    expect(manifest?.firetv?.storeUrl).toContain('B0HR7M7XT7');
    expect(manifest?.vega?.storeUrl).toContain('amzns://apps');
    expect(isInstalledOutdated({ version: '1.0.11', build: '40' }, manifest!.ios!)).toBe(false);
    expect(isInstalledOutdated({ version: '1.0.9', build: '20' }, manifest!.android!)).toBe(false);
    expect(isInstalledOutdated({ version: '1.0.7', build: '1' }, manifest!.vega!)).toBe(false);
  });

  it.each([
    ['tvos', '1.0.10', '31', true],
    ['tvos', '1.0.11', '46', true],
    ['tvos', '1.0.11', '47', true],
    ['tvos', '1.0.12', '47', true],
    ['tvos', '1.0.12', '48', false],
    ['firetv', '1.0.9', '60', true],
    ['firetv', '1.0.9', '61', true],
    ['firetv', '1.0.9', '62', true],
    ['firetv', '1.0.9', '65', false],
    ['ios', '1.0.10', '24', true],
    ['ios', '1.0.11', '24', true],
    ['ios', '1.0.11', '40', false],
    ['android', '1.0.9', '61', false],
    ['android', '1.0.9', '64', false],
    ['vega', '1.0.6', '1', true],
    ['vega', '1.0.7', '1', false],
  ] as const)('%s %s (%s) outdated: %s', (platform, version, build, outdated) => {
    const manifest = parseUpdateManifest(seed);
    expect(isInstalledOutdated({ version, build }, manifest![platform]!)).toBe(outdated);
  });

  it('drops a malformed file or a malformed platform entry', () => {
    expect(parseUpdateManifest(null)).toBeNull();
    expect(parseUpdateManifest('1.0.10')).toBeNull();
    expect(parseUpdateManifest([])).toBeNull();
    expect(parseUpdateManifest({})).toBeNull();
    expect(parsePlatformEntry({ latestVersion: '1.0.10', enabled: true })).toBeNull();
    expect(parsePlatformEntry({ latestVersion: 'beta', enabled: true, storeUrl: 'https://example.com' })).toBeNull();
    expect(
      parseUpdateManifest({
        ios: { latestVersion: 'nope', enabled: true, storeUrl: 'https://apps.apple.com/app/id6833266123' },
        android: {
          latestVersion: '1.0.9',
          enabled: true,
          storeUrl: 'market://details?id=com.garrettscales.americana',
        },
      })?.android?.latestVersion,
    ).toBe('1.0.9');
  });

  it('keeps minimumVersion informational and requires a boolean enabled flag', () => {
    const entry = parsePlatformEntry({
      latestVersion: '1.0.10',
      minimumVersion: '1.0.0',
      enabled: true,
      storeUrl: 'https://apps.apple.com/app/id6833266123',
    });
    expect(entry?.minimumVersion).toBe('1.0.0');
    expect(parsePlatformEntry({ latestVersion: '1.0.10', enabled: 'yes', storeUrl: 'https://example.com' })).toBeNull();
  });
});
