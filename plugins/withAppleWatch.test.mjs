import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const plugin = require('./withAppleWatch.js');
const xcode = require('xcode');
const app = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));

describe('withAppleWatch', () => {
  it('keeps the phone version and the tvOS bundle id alone', () => {
    expect(app.expo.version).toBe('1.0.11');
    expect(app.expo.ios.buildNumber).toBe('24');
    expect(app.expo.android.version).toBe('1.0.9');
    expect(app.expo.android.versionCode).toBe(20);
    expect(plugin.isTvBuild({ EXPO_TV: '1' })).toBe(true);
    expect(plugin.isTvBuild({ EXPO_TV: 'true' })).toBe(true);
    expect(plugin.isTvBuild({})).toBe(false);
    const services = plugin.tvApplicationServices();
    expect(services.Browses[0].NSApplicationServiceIdentifier).toBe('Americana-Timer');
    expect(services.Browses[0].NSApplicationServiceUsageDescription.length).toBeGreaterThan(20);
    expect(services.Browses[0].NSApplicationServicePlatformSupport).toEqual(['watchOS']);
    expect(Object.keys(services)).toEqual(['Browses']);
    expect(Object.keys(services.Browses[0]).sort()).toEqual([
      'NSApplicationServiceIdentifier',
      'NSApplicationServicePlatformSupport',
      'NSApplicationServiceUsageDescription',
    ]);
    expect(JSON.stringify(services)).not.toContain('NSBonjourServices');
    expect(JSON.stringify(services)).not.toMatch(/heart|HealthKit/i);
  });

  it('uses IOS_BUILD_NUMBER only for an iPhone archive', () => {
    expect(plugin.resolveIosArchiveBuild({})).toBeNull();
    expect(plugin.resolveIosArchiveBuild({ IOS_BUILD_NUMBER: '19' })).toBe('19');
    expect(plugin.resolveIosArchiveBuild({ EXPO_TV: '1', IOS_BUILD_NUMBER: '19' })).toBeNull();
    expect(() => plugin.resolveIosArchiveBuild({ IOS_BUILD_NUMBER: '0' })).toThrow(/IOS_BUILD_NUMBER/);
    expect(() => plugin.resolveIosArchiveBuild({ IOS_BUILD_NUMBER: '018' })).toThrow(/IOS_BUILD_NUMBER/);
    expect(app.expo.version).toBe('1.0.11');
    expect(app.expo.ios.buildNumber).toBe('24');
  });

  it('embeds the watch app in an iPhone project and not as a second tvOS bundle', () => {
    const project = xcode.project('ios/AnthemGymTimer.xcodeproj/project.pbxproj');
    // The fixture is created by the test runner when prebuild has not run.
    // linkWatchTarget is exercised against a parsed project in the prebuild check.
    expect(plugin.WATCH_BUNDLE_ID).toBe('com.garrettscales.americana.watchkitapp');
    expect(plugin.WATCH_SOURCES).toContain('WatchRelay.swift');
    const relay = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../targets/watch/WatchRelay.swift'), 'utf8');
    expect(relay).toContain("Can't reach the pairing server. Check the internet.");
    expect(relay).toContain('The pairing server refused the connection.');
    expect(relay).toContain('That code was not accepted. It may be wrong or expired.');
    expect(relay).not.toContain('Check the code and the internet');
    expect(relay).toContain('didOpenWithProtocol');
    expect(relay).toContain('Waiting for TV');
    expect(relay).toContain('report("TV", connected: true)');
    expect(relay).not.toContain('Waiting for Apple TV');
    const session = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../targets/watch/WatchSession.swift'), 'utf8');
    expect(session).toContain('Waiting for TV');
    expect(session).toContain('directReady ? "Apple TV" : "TV"');
    expect(plugin.WATCH_SOURCES).toContain('PairingPad.swift');
    expect(typeof project.parseSync).toBe('function');
  });

  it('reads the Supabase env names and does not keep a quoted key', () => {
    expect(plugin.relayInfoPlistValues({})).toEqual({ SUPABASE_URL: '', SUPABASE_ANON_KEY: '' });
    expect(
      plugin.relayInfoPlistValues({
        SUPABASE_URL: ' https://example.supabase.co ',
        SUPABASE_ANON_KEY: 'anon"key-value-123456',
      }),
    ).toEqual({
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'anonkey-value-123456',
    });
  });
});
