/**
 * Vega OS v1 has no keep-awake API. Amazon's community answer (Nov 2026) is
 * that the screensaver can start after about five minutes without remote
 * input, and low-power mode after about fifteen. Media playback holds the
 * screensaver only while audio is actually playing. This adapter is a no-op
 * so the timer screen can call the Expo keep-awake functions without crashing.
 * It does not play silent audio to defeat the screensaver.
 */
export async function activateKeepAwakeAsync(_tag?: string): Promise<void> {
  return undefined;
}

export function deactivateKeepAwake(_tag?: string): void {
  return undefined;
}

export function useKeepAwake(_tag?: string): void {
  return undefined;
}
