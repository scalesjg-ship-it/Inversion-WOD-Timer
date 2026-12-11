/**
 * D-pad map for a television setup screen.
 * Up and Down move to the control in the same column on the next row.
 * A shorter row uses the nearest column, so five chips still reach four steppers.
 * Left and Right stay on the row. The edge points at itself so focus does not leave the form.
 */

export interface SetupNavLink {
  left: string;
  right: string;
  up: string;
  down: string;
}

/** Index in `targetCount` that sits under `index` of a row of `count`. */
export function columnFor(index: number, count: number, targetCount: number): number {
  if (targetCount <= 1) return 0;
  // One control over a row sits on the middle of that row. A full-width cap
  // lines up with the second stepper, not the far-left minus.
  if (count <= 1) return Math.floor((targetCount - 1) / 2);
  const clamped = Math.max(0, Math.min(count - 1, index));
  return Math.round((clamped * (targetCount - 1)) / (count - 1));
}

export function setupNavLinks(rows: readonly (readonly string[])[]): Record<string, SetupNavLink> {
  const live = rows.map((row) => row.filter((id) => id.length > 0)).filter((row) => row.length > 0);
  const links: Record<string, SetupNavLink> = {};
  live.forEach((row, rowIndex) => {
    const above = live[rowIndex - 1] ?? row;
    const below = live[rowIndex + 1] ?? row;
    row.forEach((id, index) => {
      links[id] = {
        left: row[index - 1] ?? id,
        right: row[index + 1] ?? id,
        up: above[columnFor(index, row.length, above.length)] ?? id,
        down: below[columnFor(index, row.length, below.length)] ?? id,
      };
    });
  });
  return links;
}

export interface ConditioningRows {
  mode: 'forTime' | 'amrap' | 'emom' | 'intervals';
  /** A part editor has no lead-in. */
  partEdit: boolean;
  /** For Time cap steppers are on screen. */
  capVisible: boolean;
  /** For Time shows the cap switch. A required cap hides it. */
  capSwitch: boolean;
  intervalPresetIds: readonly string[];
}

function timeRow(testID: string): string[] {
  return [`${testID}-minutes-dec`, `${testID}-minutes-inc`, `${testID}-seconds-dec`, `${testID}-seconds-inc`];
}

/** Form rows only. The shelf and Start are added around this list. */
export function conditioningSetupRows(input: ConditioningRows): string[][] {
  const rows: string[][] = [];
  switch (input.mode) {
    case 'forTime':
      if (input.capSwitch) rows.push(['for-time-cap']);
      if (input.capVisible) rows.push(timeRow('cap'));
      break;
    case 'amrap':
      rows.push(['amrap-8', 'amrap-10', 'amrap-12', 'amrap-15', 'amrap-20']);
      rows.push(timeRow('amrap'));
      break;
    case 'emom':
      rows.push(timeRow('emom-every'));
      rows.push(['emom-rounds-8', 'emom-rounds-10', 'emom-rounds-12', 'emom-rounds-20']);
      rows.push(['rounds-dec', 'rounds-inc']);
      break;
    case 'intervals':
      if (input.intervalPresetIds.length > 0) rows.push([...input.intervalPresetIds]);
      rows.push(timeRow('work'));
      rows.push(timeRow('rest'));
      rows.push(['rounds-dec', 'rounds-inc']);
      rows.push(['interval-warning-0', 'interval-warning-10', 'interval-warning-30']);
      break;
    default: {
      const unexpected: never = input.mode;
      return unexpected;
    }
  }
  if (!input.partEdit) rows.push(timeRow('lead-in'));
  return rows;
}

export function countdownSetupRows(markIds: readonly string[]): string[][] {
  return [
    [
      'countdown-hours-dec',
      'countdown-hours-inc',
      'countdown-minutes-dec',
      'countdown-minutes-inc',
      'countdown-seconds-dec',
      'countdown-seconds-inc',
    ],
    ['add-30', 'add-60', 'add-300'],
    timeRow('lead-in'),
    [...markIds],
  ];
}
