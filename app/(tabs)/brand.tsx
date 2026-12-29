import { useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useBranding } from '@/src/branding/BrandingProvider';
import { usePreferences } from '@/src/preferences/PreferencesProvider';
import { readableDigitColor } from '@/src/branding/color';
import { TvSettings } from '@/src/components/TvSettings';
import { prepareLogo } from '@/src/branding/logo';
import { TvLogoTransfer } from '@/src/branding/lan/TvLogoTransfer';
import { gymLookPatch } from '@/src/branding/festive';
import { clockFontFamily } from '@/src/branding/palettes';
import { RESET_BRAND_LABEL, RESET_BRAND_MESSAGE, type LogoPlacement } from '@/src/branding/types';
import { useResolvedFestiveTheme } from '@/src/branding/useResolvedFestiveTheme';
import { BeatRingControls } from '@/src/components/BeatRingControls';
import { BrandChoices } from '@/src/components/BrandChoices';
import { ColorPicker } from '@/src/components/ColorPicker';
import { FestiveBackdrop } from '@/src/components/FestiveBackdrop';
import { FestiveThemeChoices } from '@/src/components/FestiveThemeChoices';
import { CornerLogo, LogoBackdrop } from '@/src/components/LogoBackdrop';
import { ProductMark } from '@/src/components/ProductMark';
import { RouteErrorBoundary } from '@/src/components/RouteErrorBoundary';
import { TvFocusPressable, TvTextField } from '@/src/components/TvFocus';
import { TvLogoUrl } from '@/src/components/TvLogoUrl';
import { Chip, TvToggle } from '@/src/components/ui';
import { chrome } from '@/src/theme/chrome';
import { readableColumn } from '@/src/theme/layout';
import { TV_BODY_FONT, TV_SECTION_FONT, fitTvStyle, tvSafeBox } from '@/src/tv/layout';
import { watchLinkEnabled } from '@/src/watch/gate';
import { deviceConnection, deviceLabel } from '@/src/remote/deviceStatus';
import { remotePairUrl } from '@/src/remote/pairLink';
import { useRemoteLinkContext } from '@/src/remote/RemoteLinkProvider';

export function ErrorBoundary(props: { error: Error; retry: () => Promise<void> }) {
  return <RouteErrorBoundary {...props} />;
}

const PLACEMENTS: { id: LogoPlacement; label: string }[] = [
  { id: 'watermark', label: 'Watermark' },
  { id: 'fullBleed', label: 'Full bleed' },
  { id: 'corner', label: 'Corner' },
];

export default function BrandScreen() {
  const { branding, update, reset, saveError } = useBranding();
  const { preferences, update: updatePreferences, saveError: preferencesSaveError } = usePreferences();
  const settingsError = saveError ?? preferencesSaveError;
  const festiveTheme = useResolvedFestiveTheme();
  const accent = readableDigitColor(branding.uiColor, branding.backgroundColor);
  const digits = readableDigitColor(branding.digitColor, branding.backgroundColor);
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const { width, height } = useWindowDimensions();
  const tv = Platform.isTV === true;
  const appleWatch = watchLinkEnabled({ os: Platform.OS, tv });
  const watchLink = useRemoteLinkContext();
  const box = tvSafeBox(tv, width, height);
  const labelStyle = [styles.fieldLabel, tv && styles.fieldLabelTv];

  const storeLogo = async (uri: string) => {
    try {
      const logoUri = await prepareLogo(uri);
      await update({ logoUri });
    } catch {
      Alert.alert('Logo', 'That image could not be saved on this device. Try a smaller file.');
    }
  };

  // The pickers have no tvOS native module and throw when imported there,
  // so they load only when a phone opens them. TV gets its logo over Wi-Fi.
  const pickLibrary = async () => {
    try {
      const ImagePicker = await import('expo-image-picker');
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Photo library', 'Allow photo access to put your gym logo on the timer.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
      });
      if (result.canceled || !result.assets[0]) return;
      await storeLogo(result.assets[0].uri);
    } catch {
      Alert.alert('Photo library', 'The photo picker is not available right now.');
    }
  };

  const pickFile = async () => {
    try {
      const DocumentPicker = await import('expo-document-picker');
      const result = await DocumentPicker.getDocumentAsync({
        type: ['image/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets[0]) return;
      await storeLogo(result.assets[0].uri);
    } catch {
      Alert.alert('Files', 'That file could not be opened.');
    }
  };

  const confirmReset = () => {
    Alert.alert(
      RESET_BRAND_LABEL,
      RESET_BRAND_MESSAGE,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Reset', style: 'destructive', onPress: () => void reset() },
      ],
    );
  };

  if (tv) {
    return (
      <TvSettings
        branding={branding}
        accent={accent}
        update={update}
        reset={reset}
        saveError={settingsError}
        voiceCountdown={preferences.voiceCountdown}
        onVoiceCountdown={(voiceCountdown) => void updatePreferences({ voiceCountdown })}
        includeWatch={appleWatch}
        watch={
          appleWatch
            ? {
                message:
                  (globalThis as { __TV_WATCH_MESSAGE__?: string }).__TV_WATCH_MESSAGE__ ?? watchLink.message,
                code: (globalThis as { __TV_WATCH_CODE__?: string }).__TV_WATCH_CODE__ ?? watchLink.pairingCode,
                offerUnpair: watchLink.offerUnpair,
                onPresent: watchLink.presentPicker,
                onRefresh: watchLink.pairWithCode,
                onUnpair: watchLink.unpair,
              }
            : null
        }
        phonePairing={(Platform.OS as string) !== 'kepler' || watchLink.relayConfigured}
        remote={{
          code: watchLink.phoneCode,
          pairUrl: watchLink.phoneCode
            ? remotePairUrl({ code: watchLink.phoneCode, token: watchLink.phoneToken, lan: watchLink.lanEndpoint })
            : null,
          message:
            watchLink.protocolNotice ??
            ((Platform.OS as string) === 'kepler' && !watchLink.relayConfigured
              ? 'Phone remote needs SUPABASE_URL and SUPABASE_ANON_KEY in this Vega build. Both the TV and the phone need internet.'
              : phonePaneMessage(watchLink.phoneCode !== null, watchLink.relayConfigured, watchLink.lanEndpoint)),
          phones: watchLink.phones.map((phone) => ({
            pairingId: phone.pairingId,
            label: deviceLabel(phone),
            status: deviceConnection(phone),
          })),
          onPair: watchLink.pairPhone,
          onStop: watchLink.stopPhonePairing,
          onUnpair: watchLink.unpairDevice,
          pendingLabel: watchLink.pendingLabel,
          onAllow: watchLink.allowPairing,
          onDeny: watchLink.denyPairing,
        }}
      />
    );
  }

  return (
    <SafeAreaView style={[styles.safe, tv && { paddingHorizontal: box.horizontal, paddingTop: box.vertical }]} edges={tv ? [] : ['top']}>
      <ScrollView
        testID="screen-brand"
        style={tv ? styles.scrollTv : undefined}
        contentContainerStyle={[styles.content, tv ? styles.contentTv : readableColumn]}
        keyboardShouldPersistTaps="handled"
      >
        <ProductMark variant="wordmark" color={accent} large={tv} />
        <Text style={[styles.title, tv && styles.titleTv]}>Brand</Text>
        <Text style={[styles.lede, tv && styles.ledeTv]}>
          Your gym name, colors, and logo stay on this device. The timer reads them on every screen.
        </Text>

        <Text style={labelStyle}>Display</Text>
        <BeatRingControls accent={accent} digits={digits} background={branding.backgroundColor} />
        <View style={styles.switchRow}>
          <View style={styles.switchCopy}>
            <Text style={styles.voiceLabel}>Holiday animations</Text>
            <Text style={styles.help}>
              On holidays, a light animation with character marks and a rare flyover plays behind the logo. Gym colors stay as they are. Off hides the date animation.
            </Text>
          </View>
          <Switch
            testID="holiday-animations"
            accessibilityLabel="Holiday animations"
            value={preferences.holidayAnimations}
            onValueChange={(holidayAnimations) => {
              void updatePreferences({ holidayAnimations });
              if (holidayAnimations && branding.festiveTheme === 'off') void update({ festiveTheme: 'auto' });
            }}
            trackColor={{ false: '#2A3140', true: accent }}
            thumbColor={chrome.text}
          />
        </View>

        <Text style={labelStyle}>Sound</Text>
        <View style={styles.switchRow}>
          <View style={styles.switchCopy}>
            <Text style={styles.voiceLabel}>Voice countdown</Text>
            <Text style={styles.help}>
              Says three, two, one before a round, a rest, or get ready ends. Off leaves the beeps.
            </Text>
          </View>
          <Switch
            testID="voice-countdown"
            accessibilityLabel="Voice countdown"
            value={preferences.voiceCountdown}
            onValueChange={(voiceCountdown) => void updatePreferences({ voiceCountdown })}
            trackColor={{ false: '#2A3140', true: accent }}
            thumbColor={chrome.text}
          />
        </View>

        <View
          testID="brand-preview"
          style={[styles.preview, tv && styles.previewTv, { backgroundColor: branding.backgroundColor }]}
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            setFrame({ width, height });
          }}
        >
          <FestiveBackdrop themeId={festiveTheme} width={frame.width} height={frame.height} />
          <LogoBackdrop branding={branding} width={frame.width} height={frame.height} />
          <View style={styles.previewTop}>
            <Text style={styles.previewGym} numberOfLines={1}>
              {branding.gymName}
            </Text>
            <CornerLogo branding={branding} size={42} />
          </View>
          <Text
            style={[
              styles.previewClock,
              tv && styles.previewClockTv,
              { color: digits, fontFamily: clockFontFamily(branding.clockWeight) },
            ]}
          >
            05:00
          </Text>
          <Text style={[styles.previewPhase, { color: readableDigitColor(branding.workColor, branding.backgroundColor) }]}>Work</Text>
        </View>

        <Text style={labelStyle}>Gym name</Text>
        {settingsError ? (
          <Text testID="settings-save-error" style={styles.fieldLabel}>
            {settingsError}
          </Text>
        ) : null}
        <GymNameField
          value={branding.gymName}
          onCommit={(gymName) => void update({ gymName })}
        />

        <BrandChoices branding={branding} onChange={(patch) => void update(gymLookPatch(patch))} />

        <FestiveThemeChoices branding={branding} onChange={(patch) => void update(patch)} />

        <Text style={labelStyle}>Colors</Text>
        <ColorPicker label="Work" testID="color-work" value={branding.workColor} onChange={(workColor) => void update({ workColor })} />
        <ColorPicker label="Rest" testID="color-rest" value={branding.restColor} onChange={(restColor) => void update({ restColor })} />
        <ColorPicker label="Lead-in" testID="color-lead" value={branding.leadInColor} onChange={(leadInColor) => void update({ leadInColor })} />
        <ColorPicker label="Warning" testID="color-warning" value={branding.warningColor} onChange={(warningColor) => void update({ warningColor })} />
        <ColorPicker label="Digits" testID="color-digits" value={branding.digitColor} onChange={(digitColor) => void update({ digitColor })} />
        <ColorPicker label="Background" testID="color-background" value={branding.backgroundColor} onChange={(backgroundColor) => void update({ backgroundColor })} />
        <ColorPicker label="Accent" testID="color-ui" value={branding.uiColor} onChange={(uiColor) => void update({ uiColor })} />

        <Text style={labelStyle}>Logo</Text>
        {Platform.isTV ? <TvLogoTransfer branding={branding} update={update} accent={accent} /> : null}
        {Platform.isTV ? <TvLogoUrl onStored={async (logoUri) => update({ logoUri })} /> : null}
        {Platform.isTV ? null : (
          <View style={styles.row}>
            <Pressable accessibilityRole="button" testID="pick-logo" onPress={() => void pickLibrary()} style={styles.secondary}>
              <Text style={styles.secondaryLabel}>Photo library</Text>
            </Pressable>
            <Pressable accessibilityRole="button" testID="pick-file" onPress={() => void pickFile()} style={styles.secondary}>
              <Text style={styles.secondaryLabel}>Files</Text>
            </Pressable>
          </View>
        )}
        {branding.logoUri ? (
          <TvFocusPressable
            accent={accent}
            accessibilityRole="button"
            testID="remove-logo"
            onPress={() => void update({ logoUri: null })}
            style={({ pressed }) => [tv && styles.linkHitTv, tv && pressed ? { opacity: 0.75 } : null]}
          >
            <Text style={[styles.link, tv && styles.linkTv, { color: accent }]}>Remove logo</Text>
          </TvFocusPressable>
        ) : Platform.isTV ? null : (
          <Text style={styles.help}>Any gym logo works. Pick it from your photo library or Files. It stays on this device.</Text>
        )}
        <View style={styles.chips}>
          {PLACEMENTS.map((placement) => (
            <Chip
              key={placement.id}
              label={placement.label}
              color={accent}
              selected={branding.logoPlacement === placement.id}
              onPress={() => void update({ logoPlacement: placement.id })}
              testID={`placement-${placement.id}`}
            />
          ))}
        </View>
        {tv ? (
          <TvToggle
            label="Blur the full-bleed logo"
            value={branding.logoBlur}
            onValueChange={(logoBlur) => void update({ logoBlur })}
            disabled={branding.logoPlacement !== 'fullBleed'}
            testID="logo-blur"
            accent={accent}
          />
        ) : (
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Blur the full-bleed logo</Text>
            <Switch
              testID="logo-blur"
              value={branding.logoBlur}
              onValueChange={(logoBlur) => void update({ logoBlur })}
              disabled={branding.logoPlacement !== 'fullBleed'}
              trackColor={{ false: '#2A3140', true: accent }}
              thumbColor={chrome.text}
            />
          </View>
        )}
        <Text style={styles.help}>
          Watermark sits faded behind the digits. Full bleed is darkened so the clock stays readable. Corner keeps the mark out of the numbers.
        </Text>

        <TvFocusPressable
          accessibilityRole="button"
          testID="reset-brand"
          onPress={confirmReset}
          style={({ pressed }) => [styles.reset, tv && styles.resetTv, tv && pressed ? { opacity: 0.75 } : null]}
        >
          <Text style={[styles.resetLabel, tv && styles.resetLabelTv]}>{RESET_BRAND_LABEL}</Text>
        </TvFocusPressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function GymNameField({ value, onCommit, focusUp = null }: { value: string; onCommit: (name: string) => void; focusUp?: number | null }) {
  const [text, setText] = useState(value);
  const [tracked, setTracked] = useState(value);
  const { width, height } = useWindowDimensions();
  if (value !== tracked) {
    setTracked(value);
    setText(value);
  }

  return (
    <TvTextField
      testID="brand-name"
      focusUp={focusUp}
      value={text}
      onChangeText={setText}
      onEndEditing={() => {
        const next = text.trim().slice(0, 48);
        if (!next) {
          setText(value);
          return;
        }
        onCommit(next);
      }}
      style={[styles.input, Platform.isTV && fitTvStyle(styles.inputTv, width, height)]}
      maxLength={48}
    />
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: chrome.bg,
  },
  scrollTv: {
    flex: 1,
    width: '100%',
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 40,
    gap: 12,
  },
  contentTv: {
    width: '100%',
    flexGrow: 1,
    paddingHorizontal: 0,
    paddingTop: 0,
    gap: 16,
    paddingBottom: 48,
  },
  tvPage: {
    gap: 10,
    paddingBottom: 4,
  },
  titleTv: {
    fontSize: 56,
    lineHeight: 64,
  },
  ledeTv: {
    color: chrome.muted,
    fontSize: 18,
    lineHeight: 24,
  },
  tvColumns: {
    flex: 1,
    flexDirection: 'row',
    gap: 28,
  },
  tvColumn: {
    flex: 1,
    gap: 4,
  },
  colorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  colorCell: {
    width: '50%',
    paddingRight: 8,
    paddingBottom: 4,
  },
  colorCellTight: {
    width: '33.33%',
    maxWidth: '33.33%',
  },
  previewTv: {
    height: 88,
    borderRadius: 20,
  },
  previewClockTv: {
    fontSize: 40,
    lineHeight: 46,
  },
  title: {
    fontFamily: 'Oswald',
    fontSize: 40,
    lineHeight: 44,
    color: chrome.text,
  },
  lede: {
    color: chrome.muted,
    fontSize: 15,
    lineHeight: 21,
    marginTop: -4,
  },
  preview: {
    height: 230,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: chrome.bg,
    borderWidth: 1,
    borderColor: chrome.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewTop: {
    position: 'absolute',
    top: 12,
    left: 14,
    right: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  previewGym: {
    color: chrome.text,
    fontFamily: 'OswaldMedium',
    fontSize: 16,
    flex: 1,
  },
  previewClock: {
    fontFamily: 'Oswald',
    fontSize: 84,
    lineHeight: 90,
  },
  previewPhase: {
    fontFamily: 'OswaldMedium',
    letterSpacing: 3,
    textTransform: 'uppercase',
    fontSize: 16,
  },
  fieldLabel: {
    marginTop: 8,
    color: chrome.muted,
    fontSize: 13,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    fontFamily: 'OswaldMedium',
  },
  fieldLabelTv: {
    fontSize: TV_SECTION_FONT,
    letterSpacing: 2,
  },
  input: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: chrome.line,
    backgroundColor: chrome.surface,
    color: chrome.text,
    paddingHorizontal: 14,
    fontSize: 18,
    fontFamily: 'Oswald',
  },
  inputTv: {
    minHeight: 64,
    fontSize: 28,
    borderRadius: 18,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  hexRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  swatch: {
    width: 42,
    height: 42,
    borderRadius: 12,
  },
  hexCopy: {
    flex: 1,
  },
  hexLabel: {
    color: chrome.muted,
    fontSize: 12,
    letterSpacing: 1,
    textTransform: 'uppercase',
    fontFamily: 'OswaldMedium',
  },
  hexInput: {
    color: chrome.text,
    fontFamily: 'Oswald',
    fontSize: 22,
    paddingVertical: 2,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  secondary: {
    flex: 1,
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: chrome.line,
    backgroundColor: chrome.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryLabel: {
    color: chrome.text,
    fontFamily: 'OswaldMedium',
    fontSize: 16,
  },
  link: {
    fontFamily: 'OswaldMedium',
    fontSize: 16,
  },
  linkTv: {
    fontSize: 32,
  },
  linkHitTv: {
    alignSelf: 'flex-start',
    minHeight: 76,
    paddingHorizontal: 16,
    borderRadius: 16,
    justifyContent: 'center',
  },
  help: {
    color: chrome.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  helpTv: {
    fontSize: TV_BODY_FONT,
    lineHeight: TV_BODY_FONT + 8,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  switchCopy: {
    flex: 1,
    gap: 4,
  },
  switchLabel: {
    color: chrome.text,
    flex: 1,
  },
  voiceLabel: {
    color: chrome.text,
    fontFamily: 'OswaldMedium',
    fontSize: 16,
  },
  reset: {
    marginTop: 8,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetTv: {
    minHeight: 88,
  },
  resetLabel: {
    color: '#FF8A7A',
    fontFamily: 'Oswald',
    fontSize: 20,
  },
  resetLabelTv: {
    fontSize: 36,
  },
});

/** What the Remote page says above the phone code. */
function phonePaneMessage(showingCode: boolean, relay: boolean, lan: string | null): string {
  if (!relay && !lan) {
    return 'Connect this TV to Wi-Fi to pair a phone. Internet pairing keys are not in this build.';
  }
  if (!showingCode) {
    return 'Run this clock from a phone: start, pause, ±10 seconds, rounds, and presets.';
  }
  if (lan && relay) {
    return 'Scan the code with the phone camera, or open Remote in Anthem Gym Timer and type the code. Same Wi-Fi is fastest. Otherwise both need internet.';
  }
  if (lan) {
    return 'Scan the code with the phone camera. The phone must be on the same Wi-Fi as this TV.';
  }
  return 'Open Remote in Anthem Gym Timer on the phone and type the code, or scan it. Both need internet.';
}
