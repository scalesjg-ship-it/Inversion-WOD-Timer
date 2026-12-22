import { Platform } from 'react-native';

import { televisionMode } from './televisionMode';

export { televisionMode };

if (televisionMode(Platform.OS, Platform.isTV) && Platform.isTV !== true) {
  try {
    Object.defineProperty(Platform, 'isTV', {
      configurable: true,
      enumerable: true,
      get: () => true,
    });
  } catch {
    try {
      (Platform as { isTV: boolean }).isTV = true;
    } catch {
      // Leave Platform.isTV as the runtime reported it.
    }
  }
}
