import type { PlatformUpdateEntry } from './manifest';
import type { UpdatePlatformId } from './platform';
import type { UpdateCheckOverride } from './testOverrides';

const TEST_STORE_URL: Record<UpdatePlatformId, string> = {
  ios: 'https://apps.apple.com/app/id6833266123',
  tvos: 'https://apps.apple.com/app/id6833266123',
  android: 'https://play.google.com/store/apps/details?id=com.garrettscales.americana',
  firetv: 'amzn://apps/android?asin=B0HR7M7XT7&intent=app_update',
  vega: 'amzns://apps?p=com.garrettscales.americana',
};

/**
 * A mock latest version replaces the live store identity. If the mock omits a
 * build, drop the fetched build so a production latestBuild cannot keep an
 * equal mock version looking outdated.
 */
export function applyLatestOverride(
  entry: PlatformUpdateEntry,
  override: UpdateCheckOverride | null,
): PlatformUpdateEntry {
  if (!override?.latestVersion && !override?.latestBuild) return entry;
  if (override.latestVersion) {
    const next: PlatformUpdateEntry = {
      ...entry,
      latestVersion: override.latestVersion,
    };
    if (override.latestBuild) next.latestBuild = override.latestBuild;
    else delete next.latestBuild;
    return next;
  }
  return {
    ...entry,
    latestBuild: override.latestBuild,
  };
}

/** Fetched store entry, or a synthetic entry built only from the mock URL. */
export function resolveUpdateEntry(
  platform: UpdatePlatformId,
  fetched: PlatformUpdateEntry | null,
  override: UpdateCheckOverride | null,
): PlatformUpdateEntry | null {
  const base =
    fetched ??
    (override?.latestVersion
      ? {
          latestVersion: override.latestVersion,
          latestBuild: override.latestBuild,
          enabled: true,
          storeUrl: TEST_STORE_URL[platform],
        }
      : null);
  if (!base) return null;
  return applyLatestOverride(base, override);
}
