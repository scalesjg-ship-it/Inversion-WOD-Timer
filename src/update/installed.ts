import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import type { InstalledVersion } from './compare';
import type { UpdateCheckOverride } from './testOverrides';

function trim(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

function fireTvDevice(): boolean {
  const constants = Platform.constants as { Manufacturer?: string; Brand?: string };
  const maker = `${constants?.Manufacturer ?? ''} ${constants?.Brand ?? ''}`.toLowerCase();
  if (maker.includes('amazon')) return true;
  return Constants.expoConfig?.extra != null && (Constants.expoConfig.extra as { fireTv?: boolean }).fireTv === true;
}

export function readFireTvFlag(): boolean {
  return fireTvDevice();
}

/** Native store version and build. app.json is not the source of truth. */
export function readInstalledVersion(override?: UpdateCheckOverride | null): InstalledVersion | null {
  const version = trim(override?.installedVersion) || trim(Application.nativeApplicationVersion);
  const build = trim(override?.installedBuild) || trim(Application.nativeBuildVersion);
  if (!version) return null;
  return { version, build };
}
