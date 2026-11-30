/** Portrait +1 ROUND target. Tall enough to hit without looking. */
export const PORTRAIT_ROUND_BAR_HEIGHT = 96;
/**
 * Landscape bar. The phone column also holds Finish and Reset (64pt each).
 * 96pt here pushes that stack off a 320pt-tall phone, such as iPhone SE in landscape.
 */
export const LANDSCAPE_ROUND_BAR_HEIGHT = 56;
/** Phone transport button. `styles.big` in the shared button. */
export const PHONE_TRANSPORT_BUTTON_HEIGHT = 64;
export const PHONE_CONTROL_GAP = 10;
/** iPhone SE landscape height, in points. The column has to fit inside it. */
export const IPHONE_SE_LANDSCAPE_HEIGHT = 320;

/** Height of the landscape control column, from the bottom of the screen. */
export function landscapeControlStackHeight(input: {
  showRoundBar: boolean;
  /** Finish, Reset, and any other transport buttons stacked with the bar. */
  transportButtons: number;
  safeBottom: number;
}): number {
  const bar = input.showRoundBar ? LANDSCAPE_ROUND_BAR_HEIGHT : 0;
  const buttons = Math.max(0, input.transportButtons) * PHONE_TRANSPORT_BUTTON_HEIGHT;
  const items = Math.max(0, input.transportButtons) + (input.showRoundBar ? 1 : 0);
  const gaps = Math.max(0, items - 1) * PHONE_CONTROL_GAP;
  return Math.max(0, input.safeBottom) + 8 + bar + buttons + gaps;
}
