import { isInstalledOutdated, type InstalledVersion } from './compare';
import type { PlatformUpdateEntry } from './manifest';

const IDLE_HOME_PATHS = new Set(['/', '/brand', '/remote', '/help', '/(tabs)', '/(tabs)/index', '/(tabs)/brand', '/(tabs)/remote', '/(tabs)/help']);

/** Home and the other idle tabs. Setup, countdown, workout, and the running clock stay clear. */
export function isIdleHomePath(pathname: string): boolean {
  const path = pathname.split('?')[0]?.replace(/\/+$/, '') || '/';
  return IDLE_HOME_PATHS.has(path);
}

export function dismissedForLatest(dismissedVersion: string | null | undefined, latestVersion: string): boolean {
  return typeof dismissedVersion === 'string' && dismissedVersion.trim() === latestVersion.trim();
}

export interface BannerDecisionInput {
  idleHome: boolean;
  installed: InstalledVersion | null;
  entry: PlatformUpdateEntry | null;
  dismissedVersion: string | null;
}

/**
 * Show only on an idle home screen, for an enabled platform entry, when this
 * install is older than the live store version and Later was not tapped for
 * that same latest version. A current install hides with no tap.
 */
export function shouldShowUpdateBanner(input: BannerDecisionInput): boolean {
  if (!input.idleHome) return false;
  if (!input.entry || !input.entry.enabled) return false;
  if (!input.installed) return false;
  if (!isInstalledOutdated(input.installed, input.entry)) return false;
  if (dismissedForLatest(input.dismissedVersion, input.entry.latestVersion)) return false;
  return true;
}
