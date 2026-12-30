import { usePathname } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { dismissUpdate, loadDismissedUpdates } from './dismiss';
import { fetchUpdateManifest } from './fetchManifest';
import { readFireTvFlag, readInstalledVersion } from './installed';
import type { PlatformUpdateEntry, UpdateManifest } from './manifest';
import { updatePlatformId, type UpdatePlatformId } from './platform';
import { parseUpdateCheckOverride, type UpdateCheckOverride } from './testOverrides';
import { isIdleHomePath, shouldShowUpdateBanner } from './visibility';

const TEST_STORE_URL: Record<UpdatePlatformId, string> = {
  ios: 'https://apps.apple.com/app/id6833266123',
  tvos: 'https://apps.apple.com/app/id6833266123',
  android: 'https://play.google.com/store/apps/details?id=com.garrettscales.americana',
  firetv: 'amzn://apps/android?asin=B0HR7M7XT7&intent=app_update',
  vega: 'amzns://apps?p=com.garrettscales.americana',
};

function applyLatestOverride(entry: PlatformUpdateEntry, override: UpdateCheckOverride | null): PlatformUpdateEntry {
  if (!override?.latestVersion && !override?.latestBuild) return entry;
  return {
    ...entry,
    ...(override.latestVersion ? { latestVersion: override.latestVersion } : {}),
    ...(override.latestBuild ? { latestBuild: override.latestBuild } : {}),
  };
}

/** Shared version check for the phone banner and the TV launch prompt. */
export function useUpdateOffer() {
  const pathname = usePathname();
  const tv = Platform.isTV === true;
  const platform = updatePlatformId({
    os: Platform.OS,
    tv,
    fireTv: readFireTvFlag(),
  });
  const [manifest, setManifest] = useState<UpdateManifest | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  const [override, setOverride] = useState<UpdateCheckOverride | null>(null);
  const [laterHidden, setLaterHidden] = useState(false);
  const installed = readInstalledVersion(override);

  const refresh = useCallback(() => {
    if (!platform) return;
    void loadDismissedUpdates().then((dismissed) => {
      setDismissedVersion(dismissed[platform] ?? null);
    });
    if (override?.latestVersion) return;
    void fetchUpdateManifest().then((next) => {
      setManifest(next);
    });
  }, [override, platform]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  useEffect(() => {
    let cancelled = false;
    const applyUrl = (url: string | null) => {
      const next = parseUpdateCheckOverride(url);
      if (!cancelled && next) {
        setOverride(next);
        setLaterHidden(false);
      }
    };
    void Linking.getInitialURL()
      .then((url) => applyUrl(url ?? null))
      .catch(() => undefined);
    const sub = Linking.addEventListener('url', ({ url }) => applyUrl(url));
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, []);

  const entry = useMemo(() => {
    if (!platform) return null;
    const fetched = manifest?.[platform] ?? null;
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
  }, [manifest, override, platform]);

  const visible = Boolean(
    platform &&
      shouldShowUpdateBanner({
        idleHome: isIdleHomePath(pathname),
        installed,
        entry,
        dismissedVersion: laterHidden ? (entry?.latestVersion ?? dismissedVersion) : dismissedVersion,
      }),
  );

  const hideForLater = useCallback(() => {
    if (!platform || !entry) return;
    setLaterHidden(true);
    setDismissedVersion(entry.latestVersion);
    void dismissUpdate(platform, entry.latestVersion);
  }, [entry, platform]);

  return { visible, platform, entry, hideForLater, tv };
}
