import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { holdsTvScreenAwake } from './keepAwake';

const TV_KEEP_AWAKE = 'americana-tv';

export function TvKeepAwake() {
  useEffect(() => {
    if (Platform.isTV !== true) return undefined;
    const sync = (state: string | null | undefined) => {
      if (holdsTvScreenAwake(true, state)) void activateKeepAwakeAsync(TV_KEEP_AWAKE).catch(() => undefined);
      else void deactivateKeepAwake(TV_KEEP_AWAKE).catch(() => undefined);
    };
    sync(AppState.currentState);
    const sub = AppState.addEventListener('change', sync);
    return () => {
      sub.remove();
      void deactivateKeepAwake(TV_KEEP_AWAKE).catch(() => undefined);
    };
  }, []);
  return null;
}
