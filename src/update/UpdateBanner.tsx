import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBranding } from '@/src/branding/BrandingProvider';
import { readableDigitColor } from '@/src/branding/color';
import { TvFocusPressable } from '@/src/components/TvFocus';
import { chrome } from '@/src/theme/chrome';

import { openPlatformStore } from './openStore';
import { useUpdateOffer } from './useUpdateOffer';

/** Phone and tablet banner. TV uses the launch prompt instead. */
export function UpdateBanner() {
  const insets = useSafeAreaInsets();
  const { branding } = useBranding();
  const { visible, platform, entry, hideForLater, tv } = useUpdateOffer();

  if (tv || !visible || !platform || !entry) return null;

  const accent = readableDigitColor(branding.uiColor, branding.backgroundColor);

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { paddingHorizontal: 16, paddingBottom: Math.max(insets.bottom, 8) + 64 }]}
    >
      <View testID="update-banner" accessibilityRole="summary" style={styles.card}>
        <Text style={[styles.title, { color: chrome.text }]}>Update available</Text>
        <Text style={[styles.body, { color: chrome.muted }]}>Version {entry.latestVersion} is ready in the store.</Text>
        <View style={styles.actions}>
          <TvFocusPressable
            testID="update-later"
            accessibilityRole="button"
            accessibilityLabel="Later"
            onPress={hideForLater}
            style={({ pressed }) => [styles.button, styles.later, { opacity: pressed ? 0.72 : 1 }]}
          >
            <Text style={[styles.buttonLabel, { color: chrome.text }]}>Later</Text>
          </TvFocusPressable>
          <TvFocusPressable
            testID="update-open"
            accessibilityRole="button"
            accessibilityLabel="Update"
            onPress={() => {
              void openPlatformStore(platform, entry);
            }}
            style={({ pressed }) => [styles.button, { backgroundColor: accent, opacity: pressed ? 0.72 : 1 }]}
          >
            <Text style={[styles.buttonLabel, { color: branding.backgroundColor }]}>Update</Text>
          </TvFocusPressable>
        </View>
      </View>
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
    fontSize: 16,
    letterSpacing: 0.6,
  },
  body: {
    fontFamily: 'OswaldMedium',
    fontSize: 14,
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
    fontSize: 15,
    letterSpacing: 0.6,
  },
});
