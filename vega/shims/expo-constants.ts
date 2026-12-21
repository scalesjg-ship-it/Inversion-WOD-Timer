import Constants from '@amazon-devices/expo-constants';

type ConstantsShape = {
  expoConfig?: {
    version?: string;
    extra?: Record<string, unknown>;
    ios?: { buildNumber?: string };
    android?: { versionCode?: number };
  } | null;
  platform?: {
    ios?: { buildNumber?: string };
    android?: { versionCode?: number };
  };
};

const base = (Constants ?? {}) as ConstantsShape;

/**
 * Help and the beat plan read Expo config. Vega has no Expo config plugin,
 * so this build reports the Fire TV identity the shared screens expect.
 */
const wrapped = {
  ...base,
  expoConfig: {
    ...(base.expoConfig ?? {}),
    version: base.expoConfig?.version ?? '1.0.7',
    extra: { ...(base.expoConfig?.extra ?? {}), fireTv: true },
  },
};

export default wrapped;
