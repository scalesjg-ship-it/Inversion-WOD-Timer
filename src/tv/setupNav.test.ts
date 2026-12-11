import { describe, expect, it } from 'vitest';

import { columnFor, conditioningSetupRows, countdownSetupRows, setupNavLinks } from './setupNav';

describe('setup column alignment', () => {
  it('maps a longer row onto the row below', () => {
    expect(columnFor(0, 1, 4)).toBe(1);
    expect(columnFor(0, 5, 4)).toBe(0);
    expect(columnFor(4, 5, 4)).toBe(3);
    expect(columnFor(2, 5, 4)).toBe(2);
    expect(columnFor(3, 4, 1)).toBe(0);
  });

  it('sends AMRAP straight down the same stepper column, then to Start', () => {
    const rows = [
      ...conditioningSetupRows({
        mode: 'amrap',
        partEdit: false,
        capVisible: false,
        capSwitch: false,
        intervalPresetIds: [],
      }),
      ['save-preset'],
      ['start-timer'],
    ];
    const links = setupNavLinks(rows);
    expect(links['amrap-8']?.down).toBe('amrap-minutes-dec');
    expect(links['amrap-20']?.down).toBe('amrap-seconds-inc');
    expect(links['amrap-8']?.right).toBe('amrap-10');
    expect(links['amrap-minutes-dec']?.down).toBe('lead-in-minutes-dec');
    expect(links['amrap-minutes-inc']?.down).toBe('lead-in-minutes-inc');
    expect(links['amrap-seconds-dec']?.down).toBe('lead-in-seconds-dec');
    expect(links['amrap-seconds-inc']?.down).toBe('lead-in-seconds-inc');
    expect(links['amrap-minutes-dec']?.right).toBe('amrap-minutes-inc');
    expect(links['lead-in-minutes-dec']?.down).toBe('save-preset');
    expect(links['lead-in-seconds-inc']?.down).toBe('save-preset');
    expect(links['save-preset']?.down).toBe('start-timer');
    expect(links['start-timer']?.up).toBe('save-preset');
    expect(links['save-preset']?.up).toBe('lead-in-minutes-inc');
    expect(links['amrap-8']?.up).toBe('amrap-8');
    expect(links['start-timer']?.down).toBe('start-timer');
  });

  it('gives every conditioning mode a path from the first control to Start', () => {
    const presets = ['interval-preset-tabata', 'interval-preset-bjj'];
    for (const mode of ['forTime', 'amrap', 'emom', 'intervals'] as const) {
      const rows = [
        ...conditioningSetupRows({
          mode,
          partEdit: false,
          capVisible: mode === 'forTime',
          capSwitch: mode === 'forTime',
          intervalPresetIds: presets,
        }),
        ['save-preset'],
        ['start-timer'],
      ];
      const links = setupNavLinks(rows);
      let current = rows[0]?.[0];
      const seen = new Set<string>();
      while (current && current !== 'start-timer') {
        expect(seen.has(current)).toBe(false);
        seen.add(current);
        current = links[current]?.down;
      }
      expect(current).toBe('start-timer');
    }
  });

  it('keeps a part editor on Save part with no lead-in', () => {
    const rows = [
      ...conditioningSetupRows({
        mode: 'amrap',
        partEdit: true,
        capVisible: false,
        capSwitch: false,
        intervalPresetIds: [],
      }),
      ['start-timer'],
    ];
    const links = setupNavLinks(rows);
    expect(rows.some((row) => row.some((id) => id.startsWith('lead-in')))).toBe(false);
    expect(links['amrap-minutes-dec']?.down).toBe('start-timer');
  });

  it('walks the countdown form down to Start', () => {
    const rows = [...countdownSetupRows(['mark-60', 'mark-30', 'mark-10', 'mark-final']), ['save-preset'], ['start-countdown']];
    const links = setupNavLinks(rows);
    expect(links['countdown-hours-dec']?.down).toBe('add-30');
    expect(links['countdown-seconds-inc']?.down).toBe('add-300');
    expect(links['add-30']?.down).toBe('lead-in-minutes-dec');
    expect(links['mark-60']?.down).toBe('save-preset');
    expect(links['save-preset']?.down).toBe('start-countdown');
  });
});
