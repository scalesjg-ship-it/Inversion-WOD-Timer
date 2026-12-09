import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const { applyBeatMicrophoneManifest, ensureMicrophoneUsage, MICROPHONE_USAGE, RECORD_AUDIO } = createRequire(
  import.meta.url,
)('./withBeatMicrophone.js');

const app = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
const eas = JSON.parse(readFileSync(new URL('../eas.json', import.meta.url), 'utf8'));

function manifest() {
  return {
    manifest: {
      'uses-permission': [{ $: { 'android:name': 'android.permission.INTERNET' } }],
      'uses-feature': [{ $: { 'android:name': 'android.hardware.touchscreen', 'android:required': 'false' } }],
    },
  };
}

describe('beat ring microphone manifest', () => {
  it('is registered, describes the microphone, and strips it from the Fire TV profile', () => {
    const plugins = app.expo.plugins.map((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin));
    expect(plugins[0]).toBe('./plugins/withBeatMicrophone');
    expect(app.expo.ios.infoPlist.NSMicrophoneUsageDescription).toBe(MICROPHONE_USAGE);
    expect(app.expo.android.permissions).toContain('RECORD_AUDIO');
    expect(eas.build['production-firetv'].env.EXPO_FIRE_TV).toBe('1');
    expect(eas.build['production-google-play'].env.EXPO_FIRE_TV).toBeUndefined();
  });

  it('adds an optional microphone feature for phones and removes RECORD_AUDIO for Fire TV', () => {
    const phone = applyBeatMicrophoneManifest(manifest(), false);
    const names = phone.manifest['uses-permission'].map((item) => item.$['android:name']);
    expect(names).toContain(RECORD_AUDIO);
    expect(phone.manifest['uses-feature']).toContainEqual({
      $: { 'android:name': 'android.hardware.microphone', 'android:required': 'false' },
    });
    expect(phone.manifest['uses-feature'][0].$['android:required']).toBe('false');

    const fire = applyBeatMicrophoneManifest(manifest(), true);
    expect(fire.manifest['uses-permission'].map((item) => item.$['android:name'])).not.toContain(RECORD_AUDIO);
    expect(fire.manifest['uses-feature'].some((item) => item.$['android:name'] === 'android.hardware.microphone')).toBe(false);
  });

  it('fills a missing Apple usage string and leaves one that is already set', () => {
    const empty = {};
    ensureMicrophoneUsage(empty);
    expect(empty.NSMicrophoneUsageDescription).toBe(MICROPHONE_USAGE);
    const custom = { NSMicrophoneUsageDescription: 'Already set' };
    ensureMicrophoneUsage(custom);
    expect(custom.NSMicrophoneUsageDescription).toBe('Already set');
  });
});
