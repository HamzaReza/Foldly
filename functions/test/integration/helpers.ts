/** Shared helpers for tests that run inside `firebase emulators:exec` (auth, firestore, functions). */
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

export const PROJECT_ID = process.env.GCLOUD_PROJECT ?? 'demo-foldly';
const FUNCTIONS_ORIGIN = 'http://127.0.0.1:5001';

for (const v of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) {
  if (!process.env[v])
    throw new Error(`${v} is not set: run these tests with firebase emulators:exec`);
}
if (!PROJECT_ID.startsWith('demo-'))
  throw new Error('integration tests only run on a demo- project');

const app = getApps()[0] ?? initializeApp({ projectId: PROJECT_ID });
export const db = getFirestore(app);
export const adminAuth = getAuth(app);

/** Creates (or recreates) an Auth user and returns an ID token for it. */
export async function signIn(uid: string, displayName?: string, email?: string): Promise<string> {
  await adminAuth.deleteUser(uid).catch(() => undefined);
  await adminAuth.createUser({ uid, displayName, email, emailVerified: email !== undefined });
  const token = await adminAuth.createCustomToken(uid);
  const res = await fetch(
    `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo-key`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token, returnSecureToken: true }),
    },
  );
  const json = (await res.json()) as { idToken?: string };
  if (!json.idToken) throw new Error(`sign-in failed: ${JSON.stringify(json)}`);
  return json.idToken;
}

export type CallResult =
  { ok: true; result: unknown } | { ok: false; status: string; message: string; details: unknown };

/** Calls an onCall function over the callable protocol, as the client SDK does. */
export async function call(name: string, data: unknown, idToken?: string): Promise<CallResult> {
  const res = await fetch(`${FUNCTIONS_ORIGIN}/${PROJECT_ID}/us-central1/${name}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(idToken ? { authorization: `Bearer ${idToken}` } : {}),
    },
    body: JSON.stringify({ data }),
  });
  const json = (await res.json()) as {
    result?: unknown;
    error?: { status: string; message: string; details?: unknown };
  };
  if (json.error) {
    return {
      ok: false,
      status: json.error.status,
      message: json.error.message,
      details: json.error.details,
    };
  }
  return { ok: true, result: json.result };
}

export const functionUrl = (name: string): string =>
  `${FUNCTIONS_ORIGIN}/${PROJECT_ID}/us-central1/${name}`;

export async function clearFirestore(): Promise<void> {
  await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
    { method: 'DELETE' },
  );
}
