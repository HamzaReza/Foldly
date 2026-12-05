import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { initI18n } from '@/i18n';
import { syncLayoutDirection } from '@/i18n/layoutDirection';
import { track } from '@/services/analytics';
import { initAudio, setSoundEnabled, shutdownAudio } from '@/services/audio';
import { initFirebase } from '@/services/cloud';
import { seedDemoProgressAtStartup } from '@/services/demoProgress';
import { initIap } from '@/services/iap';
import { initNotifications } from '@/services/notifications';
import { flushSnapshotOnBackground } from '@/state/gameStore';
import { waitForStoresHydrated } from '@/state/hydration';
import { useProgressStore } from '@/state/progressStore';
import { useSettingsStore } from '@/state/settingsStore';
import { AdOverlayHost } from '@/ui/ads/AdOverlayHost';
import { FONT_ASSETS } from '@/ui/fonts';
import { revealApp } from '@/ui/splash';
import { colors } from '@/ui/tokens';
import { logger } from '@/utils/logger';

void SplashScreen.preventAutoHideAsync();

/** The first screen hides the splash once laid out; this is only the safety net (spec §10). */
const SPLASH_SAFETY_MS = 1500;

/** Resolves false when the app is reloading to switch its layout direction (spec §18). */
async function bootstrap(): Promise<boolean> {
  await waitForStoresHydrated();
  // Synchronous and offline: sign-in state and sync arrive later, never blocking the first screen.
  initFirebase();
  // Screenshot builds only (`screenshots` EAS profile); dead code everywhere else.
  if (process.env.EXPO_PUBLIC_DEMO_PROGRESS === '1') await seedDemoProgressAtStartup();
  const lng = await initI18n(useSettingsStore.getState().language);
  if (await syncLayoutDirection(lng)) return false;
  useProgressStore.getState().touchOpen(Date.now());
  track('app_open', { session: useProgressStore.getState().sessionCount });
  return true;
}

/** Applies a language change; switching to or from Arabic reloads the app to flip the layout. */
async function changeLanguage(language: string): Promise<void> {
  const lng = await initI18n(language);
  await syncLayoutDirection(lng);
}

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  // Bundled font files; the splash stays up until they are in (a failed load falls back to the
  // system face rather than blocking the app).
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);
  const sound = useSettingsStore((s) => s.sound);
  const language = useSettingsStore((s) => s.language);

  useEffect(() => {
    let active = true;
    const safety = setTimeout(revealApp, SPLASH_SAFETY_MS);
    bootstrap()
      .catch((error: unknown) => {
        logger.error('Startup failed', error);
        return true;
      })
      .then((start) => {
        // While a direction reload is under way the splash stays up and nothing renders.
        if (active && start) setReady(true);
      });
    return () => {
      active = false;
      clearTimeout(safety);
    };
  }, []);

  // One AudioContext for the session; the service suspends it in the background on its own.
  useEffect(() => {
    void initAudio();
    return () => {
      void shutdownAudio();
    };
  }, []);

  useEffect(() => setSoundEnabled(sound), [sound]);

  useEffect(flushSnapshotOnBackground, []);

  // Purchases and reminders start after the first frame, once startup work is idle (spec §10,
  // §14, §16). Reminders never ask for the permission here.
  useEffect(() => {
    if (!ready) return;
    const id = requestIdleCallback(() => {
      initIap();
      initNotifications();
    });
    return () => cancelIdleCallback(id);
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    changeLanguage(language).catch((error: unknown) =>
      logger.error('Language change failed', error),
    );
  }, [language, ready]);

  if (!ready || (!fontsLoaded && fontError === null)) return null;

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{ headerShown: false, contentStyle: styles.content, animation: 'fade' }}
        />
        <AdOverlayHost />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { backgroundColor: colors.background },
});
