/**
 * Simulator CI builds set EXPO_PUBLIC_CI_SILENT_CUES so the iPhone and Apple TV
 * UI tests do not play beeps through the self-hosted Mac speakers.
 *
 * Store, TestFlight, and local release bundles leave the variable unset, so
 * this stays off. Users cannot turn it on after install: Expo inlines
 * EXPO_PUBLIC_ values into the JavaScript bundle at build time.
 *
 * Read with dot notation. Expo only replaces a static `process.env.EXPO_PUBLIC_*`
 * property access.
 */
export function ciSilentCues(): boolean {
  return process.env.EXPO_PUBLIC_CI_SILENT_CUES === '1';
}
