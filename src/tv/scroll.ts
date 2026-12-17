/**
 * Next scroll offset that puts a focused row fully inside the viewport.
 * `margin` keeps that row, including a focus ring, off the viewport edges.
 * The margin shrinks when the row is too tall to fit with the full inset.
 */
export function scrollOffsetForFocus(
  itemTop: number,
  itemHeight: number,
  viewportHeight: number,
  currentOffset: number,
  margin = 0,
): number {
  if (viewportHeight <= 0 || itemHeight <= 0) return Math.max(0, currentOffset);
  const top = Math.max(0, itemTop);
  const bottom = top + itemHeight;
  const room = viewportHeight - itemHeight;
  const edge = room > 0 ? Math.min(Math.max(0, margin), Math.floor(room / 2)) : 0;
  const viewTop = currentOffset + edge;
  const viewBottom = currentOffset + viewportHeight - edge;
  if (top < viewTop) return Math.max(0, top - edge);
  if (bottom > viewBottom) return Math.max(0, bottom - viewportHeight + edge);
  return currentOffset;
}
