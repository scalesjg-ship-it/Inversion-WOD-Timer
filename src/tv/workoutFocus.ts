export interface WorkoutFocusCell {
  id: string;
  focusable: boolean;
}

export interface WorkoutFocusInput {
  partCount: number;
  /** Index of the part whose countdown length is open, or null. */
  countdownPart: number | null;
  restChoiceCount: number;
  addChoiceCount: number;
  /** False once the part list is full. The add chips then leave the focus order. */
  canAdd: boolean;
  leadInChoiceCount: number;
  /** Android TV and Fire TV draw Back. Apple TV does not. */
  includeBack: boolean;
}

export interface FocusNeighbor {
  up: string | null;
  down: string | null;
  left: string | null;
  right: string | null;
}

/**
 * Rows on the multi-part builder, top to bottom. Disabled Move up, Move down,
 * and Remove are present so the screen can render them, and they are not
 * focusable, so the remote skips them.
 */
export function workoutFocusRows(input: WorkoutFocusInput): WorkoutFocusCell[][] {
  const parts = Math.max(0, input.partCount);
  const rows: WorkoutFocusCell[][] = [];
  if (input.includeBack) rows.push([{ id: 'back', focusable: true }]);
  rows.push([{ id: 'presets', focusable: true }]);
  for (let index = 0; index < parts; index += 1) {
    const last = index === parts - 1;
    rows.push([
      { id: `part-${index}-edit`, focusable: true },
      { id: `part-${index}-up`, focusable: index > 0 },
      { id: `part-${index}-down`, focusable: !last },
      { id: `part-${index}-remove`, focusable: parts > 1 },
    ]);
    if (input.countdownPart === index) {
      rows.push([{ id: `part-${index}-countdown`, focusable: true }]);
    }
    if (!last) {
      rows.push(
        Array.from({ length: input.restChoiceCount }, (_, choice) => ({
          id: `rest-${index}-${choice}`,
          focusable: true,
        })),
      );
    }
  }
  rows.push(
    Array.from({ length: input.addChoiceCount }, (_, choice) => ({
      id: `add-${choice}`,
      focusable: input.canAdd,
    })),
  );
  rows.push(
    Array.from({ length: input.leadInChoiceCount }, (_, choice) => ({
      id: `lead-${choice}`,
      focusable: true,
    })),
  );
  rows.push([{ id: 'start', focusable: true }]);
  return rows;
}

function focusableIn(row: readonly WorkoutFocusCell[]): WorkoutFocusCell[] {
  return row.filter((cell) => cell.focusable);
}

/**
 * D-pad neighbors. Left and Right stay in the row and skip a disabled control.
 * Up and Down move to the nearest focusable control in the adjacent row,
 * preferring the same column.
 */
export function workoutFocusLinks(rows: readonly (readonly WorkoutFocusCell[])[]): Record<string, FocusNeighbor> {
  const liveRows = rows.map((row) => focusableIn(row)).filter((row) => row.length > 0);
  const links: Record<string, FocusNeighbor> = {};
  liveRows.forEach((row, rowIndex) => {
    row.forEach((cell, column) => {
      const previousRow = liveRows[rowIndex - 1];
      const nextRow = liveRows[rowIndex + 1];
      links[cell.id] = {
        left: row[column - 1]?.id ?? null,
        right: row[column + 1]?.id ?? null,
        up: previousRow ? (previousRow[Math.min(column, previousRow.length - 1)]?.id ?? null) : null,
        down: nextRow ? (nextRow[Math.min(column, nextRow.length - 1)]?.id ?? null) : null,
      };
    });
  });
  return links;
}
