import { describe, expect, it } from 'vitest';

import { compareBuilds, compareVersions, isInstalledOutdated, parseVersionParts } from './compare';

describe('version compare', () => {
  it('orders older, equal, and newer marketing versions', () => {
    expect(compareVersions('1.0.9', '1.0.10')).toBe(-1);
    expect(compareVersions('1.0.10', '1.0.10')).toBe(0);
    expect(compareVersions('1.0.11', '1.0.10')).toBe(1);
    expect(compareVersions('1.0', '1.0.0')).toBe(0);
    expect(compareVersions('1.0.10', '1.1.0')).toBe(-1);
  });

  it('rejects malformed versions', () => {
    expect(parseVersionParts('')).toBeNull();
    expect(parseVersionParts('1.0.10-beta')).toBeNull();
    expect(parseVersionParts('v1.0.10')).toBeNull();
    expect(compareVersions('nope', '1.0.10')).toBeNull();
    expect(isInstalledOutdated({ version: 'nope', build: '1' }, { latestVersion: '1.0.10' })).toBe(false);
    expect(isInstalledOutdated({ version: '1.0.9', build: '1' }, { latestVersion: 'soon' })).toBe(false);
  });

  it('uses build numbers only when the marketing versions match', () => {
    expect(compareBuilds('19', '20')).toBe(-1);
    expect(compareBuilds('20', '20')).toBe(0);
    expect(compareBuilds('21', '20')).toBe(1);
    expect(compareBuilds('20a', '20')).toBeNull();
    expect(
      isInstalledOutdated({ version: '1.0.10', build: '23' }, { latestVersion: '1.0.10', latestBuild: '24' }),
    ).toBe(true);
    expect(
      isInstalledOutdated({ version: '1.0.10', build: '24' }, { latestVersion: '1.0.10', latestBuild: '24' }),
    ).toBe(false);
    expect(
      isInstalledOutdated({ version: '1.0.10', build: '25' }, { latestVersion: '1.0.10', latestBuild: '24' }),
    ).toBe(false);
    expect(isInstalledOutdated({ version: '1.0.10', build: '1' }, { latestVersion: '1.0.10' })).toBe(false);
    expect(
      isInstalledOutdated({ version: '1.0.9', build: '99' }, { latestVersion: '1.0.10', latestBuild: '1' }),
    ).toBe(true);
  });

  it('does not treat a newer install as outdated', () => {
    expect(isInstalledOutdated({ version: '1.0.11', build: '1' }, { latestVersion: '1.0.10', latestBuild: '99' })).toBe(
      false,
    );
  });
});
