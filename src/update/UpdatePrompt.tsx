import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  BackHandler,
  Platform,
  StyleSheet,
  Text,
  TVEventControl,
  TVFocusGuideView,
  useWindowDimensions,
  View,
} from 'react-native';

import { useBranding } from '@/src/branding/BrandingProvider';
import { readableDigitColor } from '@/src/branding/color';
import { TvFocusPressable } from '@/src/components/TvFocus';
import type { TvPressableHost } from '@/src/components/TvTabFocus';
import { chrome } from '@/src/theme/chrome';
import { tvSafeInset, tvScaled } from '@/src/tv/layout';
import { useTVEventHandler } from '@/src/tv/tvEvents';
import { useTvFocusTag } from '@/src/tv/useTvFocusTag';

import { openPlatformStore } from './openStore';
import { useUpdateOffer } from './useUpdateOffer';

const PromptGuide = TVFocusGuideView ?? View;
const useTvRemote = typeof useTVEventHandler === 'function' ? useTVEventHandler : () => {};
const UpdatePromptOpenContext = createContext(false);

export function useUpdatePromptOpen(): boolean {
  return useContext(UpdatePromptOpenContext);
}

/**
 * TV launch prompt. Focus stays on Later and Update until Later, Menu, or Back
 * dismisses that latest version. Hidden on setup, countdown, and the clock.
 */
export function UpdatePrompt({ children }: { children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  const { branding } = useBranding();
  const { visible, platform, entry, hideForLater, tv } = useUpdateOffer();
  const [laterTag, bindLater] = useTvFocusTag();
  const [updateTag, bindUpdate] = useTvFocusTag();
  const laterHost = useRef<TvPressableHost | null>(null);
  const [laterNode, setLaterNode] = useState<TvPressableHost | null>(null);
  const open = tv && visible && platform != null && entry != null;
  const kepler = (Platform.OS as string) === 'kepler';

  useEffect(() => {
    if (!open) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      hideForLater();
      return true;
    });
    return () => subscription.remove();
  }, [hideForLater, open]);

  useTvRemote((event) => {
    if (!open) return;
    if (event.eventType === 'menu' || event.eventType === 'back') hideForLater();
  });

  useEffect(() => {
    if (!open) return;
    TVEventControl?.enableTVMenuKey();
    return () => TVEventControl?.disableTVMenuKey();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      laterHost.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [laterNode, open]);

  const accent = readableDigitColor(branding.uiColor, branding.backgroundColor);
  const inset = tvSafeInset(true);
  const titleSize = tvScaled(36, width, height);
  const bodySize = tvScaled(26, width, height);
  const buttonSize = tvScaled(28, width, height);

  return (
    <UpdatePromptOpenContext.Provider value={open}>
      {/* While the prompt is up, the home screen and tab bar must leave the
          focus tree. Otherwise Apple TV keeps focus on the WOD tab. */}
      <PromptGuide collapsable={false} focusable={open ? false : undefined} style={styles.shell}>
        {children}
      </PromptGuide>
      {open && platform && entry ? (
        <View style={styles.overlay} testID="update-banner" accessibilityViewIsModal>
          <View style={[styles.scrim, { padding: inset }]}>
            <PromptGuide
              collapsable={false}
              autoFocus
              destinations={laterNode ? [laterNode] : undefined}
              {...(kepler
                ? {}
                : {
                    trapFocusUp: true,
                    trapFocusDown: true,
                    trapFocusLeft: true,
                    trapFocusRight: true,
                  })}
              style={[styles.card, { padding: tvScaled(36, width, height), borderRadius: tvScaled(22, width, height) }]}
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
                  hasTVPreferredFocus
                  focusRight={updateTag}
                  onHost={(node) => {
                    laterHost.current = node;
                    setLaterNode(node);
                    bindLater(node);
                  }}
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
                  <Text style={[styles.buttonLabel, { color: branding.backgroundColor, fontSize: buttonSize }]}>
                    Update
                  </Text>
                </TvFocusPressable>
              </View>
            </PromptGuide>
          </View>
        </View>
      ) : null}
    </UpdatePromptOpenContext.Provider>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 20,
  },
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(7, 8, 10, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    width: '62%',
    maxWidth: 920,
    backgroundColor: chrome.surfaceRaised,
    borderColor: chrome.line,
    borderWidth: 1,
    gap: 12,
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
    gap: 16,
    marginTop: 8,
  },
  button: {
    minHeight: 64,
    minWidth: 160,
    borderRadius: 14,
    paddingHorizontal: 24,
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
