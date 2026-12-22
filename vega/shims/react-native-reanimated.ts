/**
 * Vega shim. The shared app imports 'react-native-reanimated' only for its
 * side effects (app/_layout.tsx) and never uses a Reanimated API. Loading
 * Amazon's Reanimated 4 system bundle pulls in the Worklets system bundle,
 * which the Vega build left out of keplerscript-app-config.json, so the app
 * crashed on JSThread before its first frame. This no-op keeps that import
 * from loading Reanimated on Vega.
 */
export {};
