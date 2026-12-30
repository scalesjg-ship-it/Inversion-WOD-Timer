import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Image, Platform, View } from 'react-native';
import 'react-native-reanimated';

import { BrandingProvider, useBranding } from '@/src/branding/BrandingProvider';
import { getHolidayPreview } from '@/src/branding/holidayPreview';
import { BeatProvider } from '@/src/beat/BeatProvider';
import { RouteErrorBoundary } from '@/src/components/RouteErrorBoundary';
import { PreferencesProvider, usePreferences } from '@/src/preferences/PreferencesProvider';
import { PhoneRemoteProvider } from '@/src/remote/phone/PhoneRemoteProvider';
import { RemoteLinkProvider } from '@/src/remote/RemoteLinkProvider';
import { StoreReviewLaunch } from '@/src/review/StoreReviewLaunch';
import { UpdateBanner } from '@/src/update/UpdateBanner';
import { UpdatePrompt } from '@/src/update/UpdatePrompt';
import { TvKeepAwake } from '@/src/tv/TvKeepAwake';
import { ResumeActiveWorkout } from '@/src/session/ResumeActiveWorkout';
import { TimerSessionProvider, useTimerSession } from '@/src/session/TimerSession';
import { chrome } from '@/src/theme/chrome';

export function ErrorBoundary(props: { error: Error; retry: () => Promise<void> }) {
  return <RouteErrorBoundary {...props} />;
}

void SplashScreen.preventAutoHideAsync().catch(() => {});
void getHolidayPreview();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Oswald: require('../assets/fonts/Oswald-Bold.ttf'),
    OswaldMedium: require('../assets/fonts/Oswald-Medium.ttf'),
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  return (
    <BrandingProvider>
      <PreferencesProvider>
        <TimerSessionProvider>
          <RemoteLinkProvider>
            <PhoneRemoteProvider>
              <BeatProvider>
                <StoreReviewLaunch />
                <RootGate fontsLoaded={loaded} />
              </BeatProvider>
            </PhoneRemoteProvider>
          </RemoteLinkProvider>
        </TimerSessionProvider>
      </PreferencesProvider>
    </BrandingProvider>
  );
}

function RootGate({ fontsLoaded }: { fontsLoaded: boolean }) {
  const { ready } = useBranding();
  const { ready: preferencesReady } = usePreferences();
  const { ready: sessionReady } = useTimerSession();

  useEffect(() => {
    if (fontsLoaded && ready && preferencesReady && sessionReady) {
      void SplashScreen.hideAsync();
    }
  }, [fontsLoaded, preferencesReady, ready, sessionReady]);

  if (!fontsLoaded || !ready || !preferencesReady || !sessionReady) {
    // iPhone keeps the native splash (null). TV draws the same mark centered in the window
    // so a Fire OS splash that sits left of center is covered as soon as JS runs.
    if (Platform.isTV !== true) return null;
    return (
      <View style={{ flex: 1, backgroundColor: '#07080A', alignItems: 'center', justifyContent: 'center' }}>
        <Image
          source={require('../assets/images/splash-icon.png')}
          resizeMode="contain"
          style={{ width: '100%', height: '100%' }}
          accessibilityIgnoresInvertColors
        />
      </View>
    );
  }

  const screens = (
    <>
      <StatusBar style="light" />
      <TvKeepAwake />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: chrome.bg },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="setup" />
        <Stack.Screen name="countdown" />
        <Stack.Screen name="timer" options={{ gestureEnabled: false, animation: 'fade' }} />
      </Stack>
      <ResumeActiveWorkout />
      {Platform.isTV === true ? null : <UpdateBanner />}
    </>
  );

  if (Platform.isTV === true) {
    return <UpdatePrompt>{screens}</UpdatePrompt>;
  }

  return screens;
}
