import { usePathname } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, BackHandler, Linking, Platform, StyleSheet, Text, TVEventControl, TVFocusGuideView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBranding } from '@/src/branding/BrandingProvider';
import { readableDigitColor } from '@/src/branding/color';
import { TvFocusPressable } from '@/src/components/TvFocus';
import { chrome } from '@/src/theme/chrome';
import { tvSafeInset, tvScaled } from '@/src/tv/layout';
import { useTVEventHandler } from '@/src/tv/tvEvents';
import { useTvFocusTag } from '@/src/tv/useTvFocusTag';

import { dismissUpdate, loadDismissedUpdates } from './dismiss';
import { fetchUpdateManifest } from './fetchManifest';
import { readFireTvFlag, readInstalledVersion } from './installed';
import type { PlatformUpdateEntry, UpdateManifest } from './manifest';
import { openPlatformStore } from './openStore';
import { updatePlatformId, type UpdatePlatformId } from './platform';
import { usePublishUpdateBannerLaterTag } from './bannerFocus';
import { parseUpdateCheckOverride, type UpdateCheckOverride } from './testOverrides';
import { isIdleHomePath, shouldShowUpdateBanner } from './visibility';

const BannerGuide = TVFocusGuideView ?? View;
const useTvRemote = typeof useTVEventHandler === 'function' ? useTVEventHandler : () => {};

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

export function UpdateBanner() {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { branding } = useBranding();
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
  const [laterTag, bindLater] = useTvFocusTag();
  const [updateTag, bindUpdate] = useTvFocusTag();
  const publishLaterTag = usePublishUpdateBannerLaterTag();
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

  useEffect(() => {
    if (!visible || !tv) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      hideForLater();
      return true;
    });
    return () => subscription.remove();
  }, [hideForLater, tv, visible]);

  useTvRemote((event) => {
    if (!visible || !tv) return;
    if (event.eventType === 'menu' || event.eventType === 'back') hideForLater();
  });

  useEffect(() => {
    publishLaterTag(visible && tv ? laterTag : null);
    return () => publishLaterTag(null);
  }, [laterTag, publishLaterTag, tv, visible]);

  useEffect(() => {
    if (!visible || !tv) return;
    TVEventControl?.enableTVMenuKey();
    return () => TVEventControl?.disableTVMenuKey();
  }, [tv, visible]);

  if (!visible || !platform || !entry) return null;

  const accent = readableDigitColor(branding.uiColor, branding.backgroundColor);
  const inset = tv ? tvSafeInset(true) : 16;
  const titleSize = tv ? tvScaled(28, width, height) : 16;
  const bodySize = tv ? tvScaled(22, width, height) : 14;
  const buttonSize = tv ? tvScaled(24, width, height) : 15;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        tv
          ? { paddingHorizontal: inset, paddingBottom: inset }
          : { paddingHorizontal: 16, paddingBottom: Math.max(insets.bottom, 8) + 64 },
      ]}
    >
      <BannerGuide collapsable={false} style={styles.guide}>
        <View
          testID="update-banner"
          accessibilityRole="summary"
          style={[styles.card, tv ? { padding: tvScaled(20, width, height), borderRadius: tvScaled(18, width, height) } : null]}
        >
          <Text style={[styles.title, { fontSize: titleSize, color: chrome.text }]}>Update available</Text>
          <Text style={[styles.body, { fontSize: bodySize, color: chrome.muted }]}>
            Version {entry.latestVersion} is ready in the store.
          </Text>
          <View style={styles.actions}>
            <TvFocusPressable
              testID="update-later"
              accessibilityRole="button"
              accessibilityLabel="Later"
              focusable
              focusRight={updateTag}
              onHost={bindLater}
              onPress={hideForLater}
              style={({ pressed }) => [styles.button, styles.later, { opacity: pressed ? 0.72 : 1 }]}
            >
              <Text style={[styles.buttonLabel, { color: chrome.text, fontSize: buttonSize }]}>Later</Text>
            </TvFocusPressable>
            <TvFocusPressable
              testID="update-open"
              accessibilityRole="button"
              accessibilityLabel="Update"
              focusable
              focusLeft={laterTag}
              onHost={bindUpdate}
              onPress={() => {
                void openPlatformStore(platform, entry);
              }}
              style={({ pressed }) => [styles.button, { backgroundColor: accent, opacity: pressed ? 0.72 : 1 }]}
            >
              <Text style={[styles.buttonLabel, { color: branding.backgroundColor, fontSize: buttonSize }]}>Update</Text>
            </TvFocusPressable>
          </View>
        </View>
      </BannerGuide>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  guide: {
    width: '100%',
  },
  card: {
    backgroundColor: chrome.surfaceRaised,
    borderColor: chrome.line,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 8,
  },
  title: {
    fontFamily: 'Oswald',
    letterSpacing: 0.6,
  },
  body: {
    fontFamily: 'OswaldMedium',
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  button: {
    minHeight: 44,
    minWidth: 96,
    borderRadius: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  later: {
    borderWidth: 1,
    borderColor: chrome.line,
    backgroundColor: 'transparent',
  },
  buttonLabel: {
    fontFamily: 'Oswald',
    letterSpacing: 0.6,
  },
});
