import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';


/** Minimal PCM WAV reader: returns duration and peak level in dBFS. */
function readPcmWav(path) {
  const buf = readFileSync(path);
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error(`not a wav: ${path}`);
  }
  let offset = 12;
  let sampleRate = 0;
  let channels = 1;
  let bits = 16;
  let data = null;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === 'fmt ') {
      channels = buf.readUInt16LE(offset + 10);
      sampleRate = buf.readUInt32LE(offset + 12);
      bits = buf.readUInt16LE(offset + 22);
    } else if (id === 'data') {
      data = buf.subarray(offset + 8, offset + 8 + size);
    }
    offset += 8 + size + (size % 2);
  }
  if (!data || bits !== 16 || sampleRate === 0) throw new Error(`unsupported wav: ${path}`);
  let peak = 0;
  for (let i = 0; i + 1 < data.length; i += 2) {
    peak = Math.max(peak, Math.abs(data.readInt16LE(i)));
  }
  const frames = data.length / 2 / channels;
  return { duration: frames / sampleRate, peakDb: 20 * Math.log10(peak / 32768), sampleRate };
}

const root = resolve(process.cwd());

describe('final start beep', () => {
  for (const rel of ['assets/sounds/start.wav', 'vega/assets/raw/start.wav']) {
    it(`${rel} lasts about one second at full scale without clipping`, () => {
      const wav = readPcmWav(resolve(root, rel));
      expect(wav.duration).toBeGreaterThanOrEqual(0.95);
      expect(wav.duration).toBeLessThanOrEqual(1.05);
      expect(wav.peakDb).toBeGreaterThanOrEqual(-1.5);
      expect(wav.peakDb).toBeLessThanOrEqual(-0.5);
    });
  }

  it('keeps the earlier countdown tick short', () => {
    const tick = readPcmWav(resolve(root, 'assets/sounds/tick.wav'));
    expect(tick.duration).toBeLessThan(0.2);
  });

  it('ships the same start beep to Vega as to the other platforms', () => {
    expect(readFileSync(resolve(root, 'assets/sounds/start.wav')).equals(readFileSync(resolve(root, 'vega/assets/raw/start.wav')))).toBe(true);
  });
});
