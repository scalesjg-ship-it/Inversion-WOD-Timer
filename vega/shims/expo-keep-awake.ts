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

/** The timer screen chains `.catch()` on this, so it must hand back a Promise like Expo does. */
export function deactivateKeepAwake(_tag?: string): Promise<void> {
  return Promise.resolve();
}

export function useKeepAwake(_tag?: string): void {
  return undefined;
}
