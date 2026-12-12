import type { TvFocusTag } from '@/src/components/TvTabFocus';

/**
 * Visual order of the left-hand control on each setup row.
 * A screen registers only the rows it shows. Lead-in is last, then Start.
 */
export const SETUP_RAIL = {
  first: 10,
  second: 20,
  third: 30,
  fourth: 40,
  fifth: 50,
  leadIn: 90,
  /** Countdown warning chips sit under the lead-in. */
  after: 100,
} as const;

/** Native tags for the left control of each row, keyed by {@link SETUP_RAIL}. */
export type SetupRail = Readonly<Record<number, TvFocusTag | null | undefined>>;

/**
 * The next or previous left-column control. Down from the last row is Start
 * (`endTag`). Up from the first row is unset.
 */
export function railStep(
  rail: SetupRail,
  slot: number,
  direction: 'up' | 'down',
  endTag: TvFocusTag | null,
): TvFocusTag | null {
  const slots = Object.keys(rail)
    .map(Number)
    .filter((key) => rail[key] != null)
    .sort((left, right) => left - right);
  const index = slots.indexOf(slot);
  if (index < 0) return null;
  const step = direction === 'down' ? 1 : -1;
  const nextIndex = index + step;
  if (nextIndex < 0) return null;
  if (nextIndex >= slots.length) return direction === 'down' ? endTag : null;
  const nextSlot = slots[nextIndex];
  if (nextSlot == null) return null;
  return rail[nextSlot] ?? null;
}
