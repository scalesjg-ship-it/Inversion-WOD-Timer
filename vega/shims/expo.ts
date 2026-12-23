/**
 * Vega shim for the upstream 'expo' package. On Vega the only callers
 * (src/watch/native.ts and src/beat/meter.ts) ask for optional native modules
 * that do not exist here, so report them as absent. Bundling upstream expo
 * also pulled in expo-modules-core and startup polyfills meant for Expo's own
 * native runtime.
 */
export function requireOptionalNativeModule<T = unknown>(_name: string): T | null {
  return null;
}

export function requireNativeModule(name: string): never {
  throw new Error("Native module '" + name + "' is not available on Vega.");
}

export default { requireOptionalNativeModule, requireNativeModule };
