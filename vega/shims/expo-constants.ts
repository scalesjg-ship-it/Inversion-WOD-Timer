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

function trimEnv(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Help and the beat plan read Expo config. Vega has no Expo config plugin,
 * so this build reports the Fire TV identity the shared screens expect.
 * Pairing keys come from the Vega build environment via Babel inlineVegaEnv,
 * which replaces direct process.env.<NAME> dot-accesses (not computed lookups).
 */
const wrapped = {
  ...base,
  expoConfig: {
    ...(base.expoConfig ?? {}),
    version: base.expoConfig?.version ?? '1.0.7',
    extra: {
      ...(base.expoConfig?.extra ?? {}),
      fireTv: true,
      supabaseUrl: trimEnv(process.env.SUPABASE_URL),
      supabaseAnonKey: trimEnv(process.env.SUPABASE_ANON_KEY),
      logoUploadOrigin: trimEnv(process.env.LOGO_UPLOAD_ORIGIN).replace(/\/$/, ''),
    },
  },
};

export default wrapped;
