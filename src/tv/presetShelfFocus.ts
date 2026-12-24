/**
 * Television setup keeps the preset shelf between the last form row and Start.
 * Down from a shelf control lands on Start. Up returns to the row above the shelf.
 */
export function presetShelfLinks(input: {
  above: number | null;
  start: number | null;
}): { up: number | null; down: number | null } {
  return { up: input.above, down: input.start };
}

/**
 * After a focused preset is removed, keep a visible control focused.
 * Prefer the name that slid into the deleted slot, then the previous name,
 * then Save preset when the shelf is empty.
 */
export function focusAfterPresetRemoval(
  remainingIds: readonly string[],
  removedIndex: number,
): 'save' | string {
  if (remainingIds.length === 0) return 'save';
  if (removedIndex >= 0 && removedIndex < remainingIds.length) {
    return remainingIds[removedIndex] ?? 'save';
  }
  return remainingIds[remainingIds.length - 1] ?? 'save';
}
