/**
 * deleteMyAccount (callable, spec §20.2): deletes everything stored for the caller, then the Auth
 * user. Uses only request.auth.uid; there is no delete-by-email. The Admin SDK needs no recent
 * login, so this never asks the player to sign in again.
 */
import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { auth, db } from './admin';

const BATCH_SIZE = 400;

/** Every leaderboard entry of `uid`: a collection-group query plus the dates it ever submitted. */
async function leaderboardEntries(store: Firestore, uid: string): Promise<DocumentReference[]> {
  const refs = new Map<string, DocumentReference>();
  const found = await store.collectionGroup('entries').where('uid', '==', uid).get();
  for (const d of found.docs) {
    if (d.ref.path.startsWith('leaderboards/')) refs.set(d.ref.path, d.ref);
  }
  const days = await store.collection(`rateLimits/${uid}/days`).listDocuments();
  for (const day of days) {
    const ref = store.doc(`leaderboards/${day.id}/entries/${uid}`);
    refs.set(ref.path, ref);
  }
  return [...refs.values()];
}

/** Deletes users/{uid} (with grants), the leaderboard entries and the function-only docs of `uid`. */
export async function deleteUserData(store: Firestore, uid: string): Promise<void> {
  const entries = await leaderboardEntries(store, uid);
  for (let i = 0; i < entries.length; i += BATCH_SIZE) {
    const batch = store.batch();
    for (const ref of entries.slice(i, i + BATCH_SIZE)) batch.delete(ref);
    await batch.commit();
  }
  await store.recursiveDelete(store.doc(`users/${uid}`));
  await store.recursiveDelete(store.doc(`rateLimits/${uid}`));
}

const isUserNotFound = (e: unknown): boolean =>
  typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 'auth/user-not-found';

export const deleteMyAccount = onCall(
  { region: 'us-central1', invoker: 'public', memory: '256MiB', timeoutSeconds: 120, maxInstances: 5 },
  async (request): Promise<{ ok: true }> => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to delete your account.');
    const uid = request.auth.uid;
    try {
      await deleteUserData(db(), uid);
      await auth()
        .deleteUser(uid)
        .catch((e: unknown) => {
          if (!isUserNotFound(e)) throw e;
        });
    } catch (e) {
      logger.error('deleteMyAccount failed', { uid, error: String(e) });
      throw new HttpsError('internal', 'Could not delete the account. Try again.');
    }
    return { ok: true };
  },
);
