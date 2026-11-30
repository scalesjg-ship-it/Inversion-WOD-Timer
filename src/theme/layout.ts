import type { ViewStyle } from 'react-native';

/**
 * Widest a phone-style column gets. On iPad (and large Android windows) the WOD, Brand,
 * Help, setup, and countdown screens center at this width instead of stretching a
 * stepper's minus and plus a full screen apart.
 */
export const READABLE_MAX_WIDTH = 720;

export const readableColumn: ViewStyle = {
  width: '100%',
  maxWidth: READABLE_MAX_WIDTH,
  alignSelf: 'center',
};

/** Portrait timer buttons stop at this width and center, so Reset is not a full iPad wide. */
export const TRANSPORT_MAX_WIDTH = 480;

/** Side inset that keeps a full-width row at most `maxWidth` wide and centered. */
export function centeredInset(screenWidth: number, maxWidth: number, minimum: number): number {
  return Math.max(minimum, Math.round((screenWidth - maxWidth) / 2));
}
