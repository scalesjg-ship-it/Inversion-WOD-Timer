/** Vega Fire TV has no haptics motor for this app. Calls succeed and do nothing. */
export const NotificationFeedbackType = {
  Success: 'success',
  Warning: 'warning',
  Error: 'error',
} as const;

export const ImpactFeedbackStyle = {
  Light: 'light',
  Medium: 'medium',
  Heavy: 'heavy',
  Soft: 'soft',
  Rigid: 'rigid',
} as const;

export async function notificationAsync(_type?: string): Promise<void> {
  return undefined;
}

export async function impactAsync(_style?: string): Promise<void> {
  return undefined;
}

export async function selectionAsync(): Promise<void> {
  return undefined;
}
