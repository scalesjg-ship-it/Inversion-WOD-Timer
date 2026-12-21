import { useTVEventHandler as nativeUseTVEventHandler } from 'react-native';

export type TvRemoteEvent = {
  eventType: string;
  eventKeyAction?: number | string;
};

/**
 * Television remotes on iOS, Android TV, and Fire OS report through React Native.
 * Vega swaps this module for `tvEvents.kepler.ts`.
 */
export const useTVEventHandler: (handler: (event: TvRemoteEvent) => void) => void =
  typeof nativeUseTVEventHandler === 'function' ? nativeUseTVEventHandler : () => {};
