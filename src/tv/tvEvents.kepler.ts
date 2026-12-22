import { useTVEventHandler as useKeplerTVEventHandler } from '@amazon-devices/react-native-kepler';
import { useRef } from 'react';

import { normalizeKeplerEventType } from './keplerKeys';

export type TvRemoteEvent = {
  eventType: string;
  eventKeyAction?: number | string;
};

/**
 * Fire TV remote events on Vega come from the Kepler runtime, not from the
 * stock React Native export used on Fire OS.
 */
export function useTVEventHandler(handler: (event: TvRemoteEvent) => void): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  useKeplerTVEventHandler((event: TvRemoteEvent) => {
    handlerRef.current({
      ...event,
      eventType: normalizeKeplerEventType(event.eventType),
    });
  });
}
