import { describe, expect, it } from 'vitest';

import { createKeepAwakeController } from './shims/keepAwakeCore';

describe('Vega keep-awake session', () => {
  it('starts silent playback for the first tag and stops after the last tag is released', async () => {
    const events: string[] = [];
    const controller = createKeepAwakeController({
      start: async () => {
        events.push('start');
      },
      stop: async () => {
        events.push('stop');
      },
    });
    await controller.activate('timer');
    await controller.activate('tv');
    expect(controller.playing()).toBe(true);
    await controller.deactivate('timer');
    expect(controller.playing()).toBe(true);
    await controller.deactivate('tv');
    expect(controller.playing()).toBe(false);
    expect(events).toEqual(['start', 'stop']);
  });
});
