import { AppRegistry, Platform, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { BeatProvider } from '../src/beat/BeatProvider';
import type { BeatRingStyle } from '../src/beat/types';
import { BrandingProvider, useBranding } from '../src/branding/BrandingProvider';
import { readableDigitColor } from '../src/branding/color';
import { BeatRingControls } from '../src/components/BeatRingControls';
import { BeatRingView } from '../src/components/BeatRingView';
import { TvSettings } from '../src/components/TvSettings';
import { TvTabBar } from '../src/components/TvTabBar';
import { TvTabFocusProvider } from '../src/components/TvTabFocus';
import { PreferencesProvider } from '../src/preferences/PreferencesProvider';
import { chrome } from '../src/theme/chrome';

const flags = globalThis as { __BEAT_TV__?: boolean; __BEAT_OS__?: string; __BEAT_SCENE__?: string; __BEAT_STYLE__?: BeatRingStyle };

Object.defineProperty(Platform, 'isTV', {
  configurable: true,
  get: () => flags.__BEAT_TV__ === true,
});

try {
  Object.defineProperty(Platform, 'OS', {
    configurable: true,
    get: () => flags.__BEAT_OS__ ?? 'ios',
  });
} catch {
  (Platform as { OS: string }).OS = flags.__BEAT_OS__ ?? 'ios';
}

function ClockScene() {
  const style = flags.__BEAT_STYLE__ ?? 'pulse';
  const tv = flags.__BEAT_TV__ === true;
  const digitWidth = tv ? 980 : 280;
  const digitHeight = tv ? 280 : 96;
  const fontSize = tv ? 240 : 78;
  return (
    <View style={{ flex: 1, backgroundColor: '#07080A' }}>
      <View style={{ height: tv ? 10 : 6, backgroundColor: '#FF4D2E' }} />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#FF4D2E', fontFamily: 'OswaldMedium', letterSpacing: tv ? 6 : 3, fontSize: tv ? 28 : 13, marginBottom: tv ? 28 : 16, zIndex: 2 }}>
          COUNTDOWN
        </Text>
        <View style={{ width: digitWidth, height: digitHeight, alignItems: 'center', justifyContent: 'center', zIndex: 0 }}>
          <BeatRingView
            width={digitWidth}
            height={digitHeight}
            variant={style}
            sensitivity={72}
            phase={0.06}
            energy={0.95}
            color="#FF4D2E"
          />
          <Text
            style={{
              color: '#F4F7FB',
              fontFamily: 'Oswald',
              fontSize,
              lineHeight: digitHeight,
              fontVariant: ['tabular-nums'],
            }}
          >
            12:34
          </Text>
        </View>
        <Text style={{ color: '#F4F7FB', fontFamily: 'OswaldMedium', fontSize: tv ? 36 : 18, marginTop: tv ? 36 : 18, zIndex: 2 }}>Countdown</Text>
        <Text style={{ color: '#93A0B0', fontSize: tv ? 22 : 13, marginTop: 6 }}>Tap the clock to pause</Text>
      </View>
    </View>
  );
}

function PhoneSettings() {
  const { branding } = useBranding();
  const accent = readableDigitColor(branding.uiColor, branding.backgroundColor);
  const digits = readableDigitColor(branding.digitColor, branding.backgroundColor);
  return (
    <View style={{ flex: 1, backgroundColor: chrome.bg, paddingHorizontal: 20, paddingTop: 54 }}>
      <Text style={{ color: accent, fontFamily: 'Oswald', fontSize: 22, marginBottom: 8 }}>Anthem Gym Timer</Text>
      <Text style={{ color: chrome.text, fontFamily: 'Oswald', fontSize: 34, marginBottom: 6 }}>Display</Text>
      <BeatRingControls accent={accent} digits={digits} background={branding.backgroundColor} />
    </View>
  );
}

function TvSettingsScene() {
  const { branding, update, reset } = useBranding();
  const accent = readableDigitColor(branding.uiColor, branding.backgroundColor);
  return (
    <View style={{ flex: 1 }}>
      <TvTabBar />
      <TvSettings
        branding={branding}
        accent={accent}
        update={update}
        reset={reset}
        voiceCountdown={false}
        onVoiceCountdown={() => undefined}
        includeWatch={false}
        remote={{
          code: null,
          pairUrl: null,
          message: 'Pair a phone to run this clock from the gym floor.',
          phones: [],
          onPair: () => undefined,
          onStop: () => undefined,
          onUnpair: () => undefined,
        }}
      />
    </View>
  );
}

function Scene() {
  if (flags.__BEAT_SCENE__ === 'settings' && flags.__BEAT_TV__) return <TvSettingsScene />;
  if (flags.__BEAT_SCENE__ === 'settings') return <PhoneSettings />;
  return <ClockScene />;
}

function Frame() {
  const frame = (globalThis as { __BEAT_FRAME__?: { width: number; height: number } }).__BEAT_FRAME__ ?? {
    width: 1920,
    height: 1080,
  };
  const tv = flags.__BEAT_TV__ === true;
  return (
    <SafeAreaProvider>
      <View style={{ width: frame.width, height: frame.height, backgroundColor: chrome.bg }}>
        <BrandingProvider>
          <PreferencesProvider>
            <BeatProvider>
              {tv ? (
                <TvTabFocusProvider>
                  <Scene />
                </TvTabFocusProvider>
              ) : (
                <Scene />
              )}
            </BeatProvider>
          </PreferencesProvider>
        </BrandingProvider>
      </View>
    </SafeAreaProvider>
  );
}

AppRegistry.registerComponent('BeatRing', () => Frame);
const rootTag = document.getElementById('root');
if (!rootTag) throw new Error('missing screenshot root');
AppRegistry.runApplication('BeatRing', { rootTag });
