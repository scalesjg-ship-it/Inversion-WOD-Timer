import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

describe('local podspec names', () => {
  it('matches each podspec filename, which Expo uses as the pod name', () => {
    const result = spawnSync(process.execPath, ['scripts/check-podspec-names.mjs'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('podspec names match filenames');
  });

  it('keeps the beat meter JS name and the Android module name together', () => {
    const moduleRoot = join(root, 'modules/americana-beat-meter');
    const swiftDir = join(moduleRoot, 'ios');
    const kotlinDir = join(moduleRoot, 'android/src/main/java/expo/modules/americanabeatmeter');
    const swiftName = readdirSync(swiftDir).find((name) => name.endsWith('Module.swift'));
    const kotlinName = readdirSync(kotlinDir).find((name) => name.endsWith('Module.kt'));
    const js = readFileSync(join(root, 'src/beat/meter.ts'), 'utf8');
    const kotlin = readFileSync(join(kotlinDir, kotlinName), 'utf8');
    const swift = readFileSync(join(swiftDir, swiftName), 'utf8');
    const manifest = readFileSync(join(moduleRoot, 'android/src/main/AndroidManifest.xml'), 'utf8');
    expect(js).toContain("requireOptionalNativeModule?.('BeatMeter')");
    expect(kotlin).toContain('@ExpoModule("BeatMeter")');
    expect(swift).toContain('@ExpoModule("BeatMeter")');
    expect(swift).toContain('beatMeterCatchException');
    expect(manifest).not.toContain('RECORD_AUDIO');
  });
});
