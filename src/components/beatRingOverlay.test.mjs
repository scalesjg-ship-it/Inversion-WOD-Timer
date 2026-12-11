import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function source(path) {
  return readFileSync(join(root, path), 'utf8');
}

describe('beat ring touch and paint rate', () => {
  it('lets taps pass through every ring overlay', () => {
    const ring = source('src/components/BeatRingView.tsx');
    const views = ring.match(/<View\b[^>]*>/g) ?? [];
    expect(views.length).toBe(4);
    for (const view of views) {
      expect(view).toContain('pointerEvents="none"');
    }
    for (const screen of ['src/components/BeatRingControls.tsx', 'src/components/TvBeatSection.tsx']) {
      const text = source(screen);
      expect(text).not.toContain('useBeatFrame');
      expect(text).not.toContain('usePreviewBeat');
    }
  });

  it('does not set React state or send a TV tick for every loudness sample', () => {
    const provider = source('src/beat/BeatProvider.tsx');
    const levels = provider.match(/subscribeLevels\(\(level\) => \{[\s\S]*?\n    \}\)/);
    expect(levels?.[0]).toBeTruthy();
    expect(levels[0]).not.toMatch(/set[A-Z]/);
    expect(levels[0]).not.toContain('sendBeat');
    const tick = provider.slice(provider.indexOf('const tick = () => {'), provider.indexOf('const timer = setInterval'));
    expect(tick).toContain('frameForPaint');
    expect(tick).not.toContain('sendBeat');
    expect(tick).not.toContain('requestAnimationFrame');
    const phone = source('src/remote/phone/client.ts');
    expect(phone).toContain('now - this.lastBeatSent < 250');
  });
});
