import { describe, expect, it } from 'vitest';

import { createReadyGate } from './readyGate';

describe('settings ready gate', () => {
  it('applies an update after the stored document is in hand', async () => {
    const gate = createReadyGate();
    let current = { voice: false, beat: false };
    const pending = gate.run(async () => {
      current = { ...current, beat: true };
      return current;
    });
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    current = { voice: true, beat: false };
    gate.open();
    expect(await pending).toEqual({ voice: true, beat: true });
  });
});
