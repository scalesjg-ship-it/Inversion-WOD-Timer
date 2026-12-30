export const UPDATE_PLATFORMS = ['ios', 'tvos', 'android', 'firetv', 'vega'] as const;

export type UpdatePlatformId = (typeof UPDATE_PLATFORMS)[number];

export interface UpdatePlatformInput {
  os: string;
  tv: boolean;
  fireTv: boolean;
}

export function isUpdatePlatformId(value: string): value is UpdatePlatformId {
  return (UPDATE_PLATFORMS as readonly string[]).includes(value);
}

/**
 * Vega reports Fire TV extras so shared screens keep working. Check Kepler
 * first so a Vega install reads the Vega manifest entry and its own version.
 */
export function updatePlatformId(input: UpdatePlatformInput): UpdatePlatformId | null {
  if (input.os === 'kepler') return 'vega';
  if (input.os === 'ios' && input.tv) return 'tvos';
  if (input.os === 'ios') return 'ios';
  if (input.os === 'android' && input.fireTv) return 'firetv';
  if (input.os === 'android') return 'android';
  return null;
}
