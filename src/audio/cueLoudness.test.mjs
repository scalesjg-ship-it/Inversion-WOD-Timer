import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

function readPcmWav(path) {
  const buf = readFileSync(path);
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
  let sum = 0;
  let count = 0;
  for (let i = 0; i + 1 < data.length; i += 2) {
    const sample = data.readInt16LE(i);
    peak = Math.max(peak, Math.abs(sample));
    sum += sample * sample;
    count += 1;
  }
  const frames = data.length / 2 / channels;
  return {
    duration: frames / sampleRate,
    peakDb: 20 * Math.log10(peak / 32768),
    rmsDb: 20 * Math.log10(Math.sqrt(sum / count) / 32768),
  };
}

const root = resolve(process.cwd());
const cues = ['bell', 'one', 'part', 'start', 'three', 'tick', 'two', 'warning'];

describe('timer cue loudness', () => {
  for (const name of cues) {
    for (const dir of ['assets/sounds', 'vega/assets/raw']) {
      it(`${dir}/${name}.wav peaks near -1 dBFS and is loud`, () => {
        const wav = readPcmWav(resolve(root, dir, `${name}.wav`));
        expect(wav.peakDb).toBeGreaterThanOrEqual(-1.2);
        expect(wav.peakDb).toBeLessThanOrEqual(-0.8);
        expect(wav.rmsDb).toBeGreaterThan(-11);
      });
    }
  }

  it('keeps the start beep a full second', () => {
    const wav = readPcmWav(resolve(root, 'assets/sounds/start.wav'));
    expect(wav.duration).toBeGreaterThanOrEqual(0.99);
    expect(wav.duration).toBeLessThanOrEqual(1.01);
  });

  it('keeps the round bell at least one second', () => {
    const wav = readPcmWav(resolve(root, 'assets/sounds/bell.wav'));
    expect(wav.duration).toBeGreaterThanOrEqual(1);
  });
});
