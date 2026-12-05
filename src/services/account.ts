/**
 * Google sign-in, sign-out and account deletion (spec §20.2). Guests play without an account;
 * signing in links the progress on this phone with the account's cloud save (pull + merge).
 * None of these functions throws: every failure comes back as a reason the UI turns into a
 * localized toast.
 */
import {
  GoogleSignin,
  isErrorWithCode,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';

import { useAccountStore, type AccountUser } from '@/state/accountStore';
import { logger } from '@/utils/logger';

import { track } from './analytics';
import { forgetBaseline, resumeCloudSync, suspendCloudSync, syncNow } from './cloudSync';
import { getFirebase, googleWebClientId } from './firebase';
import { syncPurchaserIdentity } from './iap';

export type SignInResult =
  | { ok: true }
  | { ok: false; reason: 'cancelled' | 'noPlayServices' | 'network' | 'disabled' | 'unknown' };

export type DeleteResult =
  { ok: true } | { ok: false; reason: 'network' | 'requiresRecentLogin' | 'disabled' | 'unknown' };

type SignInFailure = Extract<SignInResult, { ok: false }>['reason'];
type DeleteFailure = Extract<DeleteResult, { ok: false }>['reason'];

/** Sign-out waits at most this long for its last push. */
const SIGN_OUT_PUSH_TIMEOUT_MS = 5_000;

/** Google Play services' CommonStatusCodes.NETWORK_ERROR, as the native module reports it. */
const GOOGLE_NETWORK_ERROR = '7';

const errorCode = (error: unknown): string | null => {
  if (typeof error !== 'object' || error === null || !('code' in error)) return null;
  const code = (error as { code: unknown }).code;
  return typeof code === 'string' || typeof code === 'number' ? String(code) : null;
};

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : typeof error === 'string' ? error : '';

/** Why a sign-in failed, from a Google Sign-In or Firebase Auth error. Pure. */
export function signInFailureReason(error: unknown): SignInFailure {
  const code = errorCode(error);
  if (code === null) return 'unknown';
  if (isErrorWithCode(error)) {
    if (code === statusCodes.SIGN_IN_CANCELLED) return 'cancelled';
    if (code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) return 'noPlayServices';
  }
  if (code === GOOGLE_NETWORK_ERROR || code === 'auth/network-request-failed') return 'network';
  return 'unknown';
}

/**
 * Why `deleteMyAccount` failed. A fetch that never reached the server surfaces as `internal`
 * with the message "internal" (HTTP status 0), so that counts as a network failure. Pure.
 */
export function deleteFailureReason(error: unknown): DeleteFailure {
  const code = errorCode(error);
  const message = errorMessage(error);
  if (code === 'auth/requires-recent-login' || /recent/i.test(message)) {
    return 'requiresRecentLogin';
  }
  switch (code) {
    case 'functions/unauthenticated':
    case 'functions/failed-precondition':
      return 'requiresRecentLogin';
    case 'functions/unavailable':
    case 'functions/deadline-exceeded':
    case 'auth/network-request-failed':
      return 'network';
    case 'functions/internal':
      return message === 'internal' ? 'network' : 'unknown';
    default:
      return 'unknown';
  }
}

export const toAccountUser = (user: User): AccountUser => ({
  uid: user.uid,
  displayName: user.displayName,
  email: user.email,
  photoURL: user.photoURL,
});

let googleConfigured = false;

function configureGoogle(): boolean {
  if (googleConfigured) return true;
  const webClientId = googleWebClientId();
  if (webClientId === null) return false;
  try {
    GoogleSignin.configure({ webClientId });
    googleConfigured = true;
  } catch (error: unknown) {
    logger.warn('Google sign-in configure failed', error);
  }
  return googleConfigured;
}

/**
 * Starts following Firebase Auth (once per JS context): a restored or new session moves the
 * store to `signedIn`, sign-out back to `guest`. Returns the unsubscribe.
 */
export function startAccount(): () => void {
  const fb = getFirebase();
  if (fb === null) {
    useAccountStore.setState({ status: 'disabled', user: null });
    return () => undefined;
  }
  if (!configureGoogle())
    logger.warn('Google sign-in disabled: EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is missing');
  return onAuthStateChanged(fb.auth, (user) => {
    if (user !== null) {
      useAccountStore.setState({ status: 'signedIn', user: toAccountUser(user) });
    } else if (useAccountStore.getState().status !== 'signingIn') {
      useAccountStore.setState({
        status: 'guest',
        user: null,
        syncState: 'idle',
        lastSyncAt: null,
      });
    } else {
      useAccountStore.setState({ user: null, syncState: 'idle', lastSyncAt: null });
    }
  });
}

/** Google account picker → Firebase credential → pull and merge the cloud save. */
export async function signIn(): Promise<SignInResult> {
  const fb = getFirebase();
  if (fb === null || !configureGoogle()) return { ok: false, reason: 'disabled' };
  const store = useAccountStore;
  if (store.getState().status === 'signedIn') return { ok: true };
  store.setState({ status: 'signingIn' });
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (response.type === 'cancelled') {
      store.setState({ status: 'guest' });
      return { ok: false, reason: 'cancelled' };
    }
    const idToken = response.data.idToken;
    if (idToken === null) {
      logger.warn('Google sign-in returned no id token (check the web client id)');
      store.setState({ status: 'guest' });
      return { ok: false, reason: 'unknown' };
    }
    const credential = await signInWithCredential(fb.auth, GoogleAuthProvider.credential(idToken));
    store.setState({ status: 'signedIn', user: toAccountUser(credential.user) });
    // Purchases.logIn(uid): guest purchases move to the account (never blocks the sign-in).
    void syncPurchaserIdentity(credential.user.uid);
  } catch (error: unknown) {
    logger.warn('Sign-in failed', error);
    store.setState({ status: fb.auth.currentUser === null ? 'guest' : 'signedIn' });
    return { ok: false, reason: signInFailureReason(error) };
  }
  // The merge runs here so the caller sees merged progress; a failed sync retries on its own.
  await syncNow();
  track('sign_in');
  return { ok: true };
}

const withTimeout = <T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });

async function signOutEverywhere(): Promise<void> {
  const fb = getFirebase();
  try {
    if (fb !== null) await firebaseSignOut(fb.auth);
  } catch (error: unknown) {
    logger.warn('Firebase sign-out failed', error);
  }
  try {
    if (googleConfigured) await GoogleSignin.signOut();
  } catch (error: unknown) {
    logger.warn('Google sign-out failed', error);
  }
  // Purchases.logOut(): the device goes back to an anonymous RevenueCat user.
  void syncPurchaserIdentity(null);
  useAccountStore.setState({
    status: fb === null ? 'disabled' : 'guest',
    user: null,
    syncState: 'idle',
    lastSyncAt: null,
  });
}

/** Pushes once (best effort), then signs out of Firebase and Google. Progress stays on the phone. */
export async function signOut(): Promise<void> {
  const fb = getFirebase();
  if (fb?.auth.currentUser != null) {
    await withTimeout(syncNow(), SIGN_OUT_PUSH_TIMEOUT_MS, false);
  }
  await signOutEverywhere();
  track('sign_out');
}

/**
 * Deletes the account on the server (`deleteMyAccount`: cloud save, grants, leaderboard entries,
 * the Auth user), then signs out. Progress on this phone stays as a guest's.
 */
export async function deleteAccount(): Promise<DeleteResult> {
  const fb = getFirebase();
  if (fb === null) return { ok: false, reason: 'disabled' };
  const uid = fb.auth.currentUser?.uid;
  if (uid === undefined) return { ok: false, reason: 'unknown' };
  // No push may recreate users/{uid} after the server deleted it.
  await suspendCloudSync();
  try {
    await httpsCallable<void, { ok: boolean }>(fb.functions, 'deleteMyAccount')();
  } catch (error: unknown) {
    logger.warn('Account deletion failed', error);
    resumeCloudSync();
    return { ok: false, reason: deleteFailureReason(error) };
  }
  await forgetBaseline(uid);
  try {
    if (googleConfigured) await GoogleSignin.revokeAccess();
  } catch (error: unknown) {
    logger.warn('Google access revoke failed', error);
  }
  await signOutEverywhere();
  resumeCloudSync();
  return { ok: true };
}
