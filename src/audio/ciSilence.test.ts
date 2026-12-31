import { afterEach, describe, expect, it } from 'vitest';

import { ciSilentCues } from './ciSilence';

describe('simulator CI silence flag', () => {
  const previous = process.env.EXPO_PUBLIC_CI_SILENT_CUES;

  afterEach(() => {
    if (previous == null) delete process.env.EXPO_PUBLIC_CI_SILENT_CUES;
    else process.env.EXPO_PUBLIC_CI_SILENT_CUES = previous;
  });

  it('stays off unless the simulator CI bundle sets the flag', () => {
    delete process.env.EXPO_PUBLIC_CI_SILENT_CUES;
    expect(ciSilentCues()).toBe(false);
    process.env.EXPO_PUBLIC_CI_SILENT_CUES = '0';
    expect(ciSilentCues()).toBe(false);
    process.env.EXPO_PUBLIC_CI_SILENT_CUES = '1';
    expect(ciSilentCues()).toBe(true);
  });
});
