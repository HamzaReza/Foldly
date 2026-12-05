import type { ConfigContext, ExpoConfig } from 'expo/config';

const ADMOB_SAMPLE_ANDROID_APP_ID = 'ca-app-pub-3940256099942544~3347511713';
const DEFAULT_ANDROID_PACKAGE = 'com.foldly.paper.app';

const env = (value: string | undefined, fallback = ''): string =>
  value && value.trim().length > 0 ? value.trim() : fallback;

// Not secrets: EAS CLI does not load .env, so these must be literal for `eas init`/`eas build`.
const OWNER = 'hamzareza';
const EAS_PROJECT_ID = 'ef327f83-4954-40e4-88ab-5886706edc2c';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Foldly',
  slug: 'foldly',
  owner: OWNER,
  scheme: 'foldly',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  userInterfaceStyle: 'automatic',
  platforms: ['android'],
  android: {
    package: env(process.env.ANDROID_PACKAGE, DEFAULT_ANDROID_PACKAGE),
    adaptiveIcon: {
      backgroundColor: '#4DA8F5',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    blockedPermissions: ['android.permission.RECORD_AUDIO'],
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#4DA8F5',
        image: './assets/images/splash-icon.png',
        imageWidth: 200,
      },
    ],
    [
      'expo-notifications',
      {
        icon: './assets/images/notification-icon.png',
        color: '#FF5E45',
      },
    ],
    [
      'expo-build-properties',
      {
        android: {
          enableMinifyInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
          // R8 strips WorkManager's Room-generated WorkDatabase_Impl (loaded by reflection),
          // which crashes release builds at launch. Required from day one.
          extraProguardRules: [
            '-keep class * extends androidx.room.RoomDatabase { <init>(); }',
            '-keep class androidx.work.impl.WorkDatabase_Impl { *; }',
            '-keep class androidx.work.impl.** { *; }',
          ].join('\n'),
        },
      },
    ],
    'expo-localization',
    [
      'react-native-audio-api',
      {
        iosBackgroundMode: false,
        androidForegroundService: false,
        androidPermissions: [],
      },
    ],
    [
      'react-native-google-mobile-ads',
      {
        androidAppId: env(
          process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID,
          ADMOB_SAMPLE_ANDROID_APP_ID,
        ),
      },
    ],
    '@react-native-google-signin/google-signin',
    'expo-dev-client',
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    eas: { projectId: EAS_PROJECT_ID },
  },
});
