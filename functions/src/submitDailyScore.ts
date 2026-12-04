/**
 * submitDailyScore (callable, spec §20.5): replays a daily on the server and keeps each player's
 * best verified entry at leaderboards/{dateKey}/entries/{uid}.
 *
 * Order: auth, payload and date window, then the per-day submission count (at most 5, counted
 * before the replay runs so bad replays cannot be retried without limit), then the replay check,
 * then the best-entry write in a transaction.
 */
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import {
  displayNameFrom,
  isBetterScore,
  isInSubmitWindow,
  MAX_SUBMISSIONS_PER_DAY,
  parseSubmitInput,
  scoreReplay,
  storedScore,
} from './logic/daily';
import { db } from './admin';

export interface SubmitResult {
  status: 'accepted' | 'notBetter';
  actions: number;
  stars: number;
}

export const rateLimitDoc = (store: Firestore, uid: string, dateKey: string) =>
  store.doc(`rateLimits/${uid}/days/${dateKey}`);

export const entryDoc = (store: Firestore, uid: string, dateKey: string) =>
  store.doc(`leaderboards/${dateKey}/entries/${uid}`);

export async function submitDailyScoreFor(
  store: Firestore,
  user: { uid: string; name: unknown },
  data: unknown,
  nowMs: number,
): Promise<SubmitResult> {
  const input = parseSubmitInput(data);
  if (input === null) throw new HttpsError('invalid-argument', 'Malformed submission.');
  if (!isInSubmitWindow(input.dateKey, nowMs)) {
    throw new HttpsError('invalid-argument', 'This daily can no longer be submitted.', {
      reason: 'date',
    });
  }

  const limitRef = rateLimitDoc(store, user.uid, input.dateKey);
  await store.runTransaction(async (tx) => {
    const snap = await tx.get(limitRef);
    const count = snap.exists ? Number(snap.get('count')) || 0 : 0;
    if (count >= MAX_SUBMISSIONS_PER_DAY) {
      throw new HttpsError('resource-exhausted', 'Too many submissions for this daily.');
    }
    tx.set(limitRef, {
      dateKey: input.dateKey,
      count: count + 1,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  const score = scoreReplay(input.dateKey, input.actions);
  if (!score.ok) {
    throw new HttpsError('invalid-argument', 'The replay is not a valid win.', {
      reason: score.reason,
    });
  }

  const ref = entryDoc(store, user.uid, input.dateKey);
  const displayName = displayNameFrom(user.name);
  return store.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const existing = snap.exists ? storedScore(snap.data()) : null;
    if (existing !== null && !isBetterScore(score.actions, existing)) {
      return { status: 'notBetter', actions: existing.actions, stars: existing.stars };
    }
    tx.set(ref, {
      uid: user.uid,
      actions: score.actions,
      stars: score.stars,
      displayName,
      region: input.region,
      createdAt: FieldValue.serverTimestamp(),
      verified: true,
    });
    return { status: 'accepted', actions: score.actions, stars: score.stars };
  });
}

export const submitDailyScore = onCall(
  { region: 'us-central1', invoker: 'public', memory: '256MiB', timeoutSeconds: 30, maxInstances: 10 },
  async (request): Promise<SubmitResult> => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to submit a score.');
    return submitDailyScoreFor(
      db(),
      { uid: request.auth.uid, name: request.auth.token.name },
      request.data,
      Date.now(),
    );
  },
);
