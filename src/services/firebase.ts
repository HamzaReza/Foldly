/**
 * Firebase JS SDK setup (spec §3, §20.1). Config comes from `EXPO_PUBLIC_FIREBASE_*`; there is no
 * google-services.json. Auth persists through AsyncStorage (`getReactNativePersistence`, resolved
 * from `@firebase/auth`'s `react-native` export). Firestore has no offline cache on React Native:
 * the persisted Zustand stores are the offline copy.
 *
 * Nothing here touches the network, so startup never waits on it. A missing config leaves the
 * services `null` (status `disabled`): logged in development, silent in release.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getApp,
  getApps,
  initializeApp,
  type FirebaseApp,
  type FirebaseOptions,
} from 'firebase/app';
import { getReactNativePersistence, initializeAuth, type Auth } from 'firebase/auth';
import { initializeFirestore, type Firestore } from 'firebase/firestore';
import { getFunctions, type Functions } from 'firebase/functions';

import { FUNCTIONS_REGION } from '@/config/constants';
import { logger } from '@/utils/logger';

export interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  functions: Functions;
}

/** The `EXPO_PUBLIC_*` values (inlined by Expo at build time; read one by one, never spread). */
export interface FirebaseEnv {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
}

const readEnv = (): FirebaseEnv => ({
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
});

const REQUIRED: readonly (keyof FirebaseEnv)[] = [
  'apiKey',
  'authDomain',
  'projectId',
  'storageBucket',
  'messagingSenderId',
  'appId',
];

/** The SDK options, or the names of the missing values. Pure. */
export function readFirebaseConfig(
  env: FirebaseEnv,
): { ok: true; options: FirebaseOptions } | { ok: false; missing: string[] } {
  const missing = REQUIRED.filter((key) => (env[key] ?? '').trim() === '');
  if (missing.length > 0) return { ok: false, missing };
  return {
    ok: true,
    options: {
      apiKey: env.apiKey,
      authDomain: env.authDomain,
      projectId: env.projectId,
      storageBucket: env.storageBucket,
      messagingSenderId: env.messagingSenderId,
      appId: env.appId,
    },
  };
}

/** The Web OAuth client of the same project (Google sign-in's `webClientId`), or null. */
export function googleWebClientId(): string | null {
  const id = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '').trim();
  return id === '' ? null : id;
}

/**
 * Kept on `globalThis` so a Fast Refresh re-run of this module reuses the instances:
 * `initializeAuth` and `initializeFirestore` throw when called twice for one app.
 */
const holder = globalThis as typeof globalThis & {
  __foldlyFirebase?: FirebaseServices | 'disabled';
};

/**
 * Initializes the SDK once (idempotent); null when the config is missing or the SDK refused it.
 * Synchronous and offline: no request is made until a service is used.
 */
export function initFirebaseSdk(env: FirebaseEnv = readEnv()): FirebaseServices | null {
  if (holder.__foldlyFirebase !== undefined) {
    return holder.__foldlyFirebase === 'disabled' ? null : holder.__foldlyFirebase;
  }
  const config = readFirebaseConfig(env);
  if (!config.ok) {
    logger.warn(`Firebase disabled: missing ${config.missing.join(', ')} (see .env.example)`);
    holder.__foldlyFirebase = 'disabled';
    return null;
  }
  try {
    const app = getApps().length > 0 ? getApp() : initializeApp(config.options);
    const auth = initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });
    // Long polling is detected automatically where WebChannel streaming is not available.
    const db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
    const functions = getFunctions(app, FUNCTIONS_REGION);
    holder.__foldlyFirebase = { app, auth, db, functions };
    return holder.__foldlyFirebase;
  } catch (error: unknown) {
    logger.error('Firebase disabled: initialization failed', error);
    holder.__foldlyFirebase = 'disabled';
    return null;
  }
}

/** The initialized services, or null (disabled, or `initFirebase` has not run yet). */
export function getFirebase(): FirebaseServices | null {
  const current = holder.__foldlyFirebase;
  return current === undefined || current === 'disabled' ? null : current;
}
