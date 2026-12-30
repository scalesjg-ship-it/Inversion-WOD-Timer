import Constants from './expo-constants';

/**
 * Vega has no expo-application native module. Read the version baked into this
 * build's Expo constants shim, which tracks vega/package.json (currently 1.0.7).
 */
export const nativeApplicationVersion: string | null =
  typeof Constants.expoConfig?.version === 'string' && Constants.expoConfig.version.trim()
    ? Constants.expoConfig.version.trim()
    : '1.0.7';

export const nativeBuildVersion: string | null = '1';

export const applicationId: string | null = 'com.garrettscales.americana';

export const applicationName: string | null = 'Anthem Gym Timer';
