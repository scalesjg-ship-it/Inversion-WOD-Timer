import { usePathname } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { dismissUpdate, loadDismissedUpdates } from './dismiss';
import { fetchUpdateManifest } from './fetchManifest';
import { readFireTvFlag, readInstalledVersion } from './installed';
import type { UpdateManifest } from './manifest';
import { resolveUpdateEntry } from './offer';
import { updatePlatformId } from './platform';
import { parseUpdateCheckOverride, shouldFetchLiveUpdateManifest, type UpdateCheckOverride } from './testOverrides';
import { isIdleHomePath, shouldShowUpdateBanner } from './visibility';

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
    if (!shouldFetchLiveUpdateManifest() || override?.latestVersion) return;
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
    return resolveUpdateEntry(platform, manifest?.[platform] ?? null, override);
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
