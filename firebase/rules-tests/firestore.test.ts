/**
 * Firestore rules tests (spec §20.6). Run on the emulator:
 *   firebase emulators:exec --only firestore --project demo-foldly "yarn --cwd firebase/rules-tests test"
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, afterEach, before, describe, test } from 'node:test';

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';

const ALICE = 'alice';
const BOB = 'bob';
const ALICE_EMAIL = 'alice@example.com';

let env: RulesTestEnvironment;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-foldly',
    firestore: { rules: readFileSync(join(__dirname, '..', 'firestore.rules'), 'utf8') },
  });
});

afterEach(async () => {
  await env.clearFirestore();
});

after(async () => {
  await env.cleanup();
});

const asAlice = (token: Record<string, unknown> = { email: ALICE_EMAIL, email_verified: true }) =>
  env.authenticatedContext(ALICE, token).firestore() as unknown as Firestore;
const asBob = () => env.authenticatedContext(BOB).firestore() as unknown as Firestore;
const asGuest = () => env.unauthenticatedContext().firestore() as unknown as Firestore;

async function seed(path: string, data: Record<string, unknown>): Promise<void> {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore() as unknown as Firestore, path), data);
  });
}

const progress = (): Record<string, unknown> => ({
  installDate: '2026-11-01',
  level: 12,
  stars: { '1': 3, '2': 2, '3': 1 },
  album: [1, 2, 3],
  albumRewards: [],
  coins: 250,
  hints: 3,
  extraPunches: 1,
  streak: 2,
  bestStreak: 5,
  lastDailyDate: '2026-12-01',
  dailyHistory: { '2026-12-01': { a: 6, s: 3, v: true } },
  giftDayIndex: 2,
  lastGiftDate: null,
  ownedSkins: ['notebook', 'kraft'],
  activeSkin: 'kraft',
  ownedShapes: ['circle'],
  activeShape: 'circle',
  tutorialDone: true,
  processedTransactions: [],
});

const save = (over: Record<string, unknown> = {}, progressOver: Record<string, unknown> = {}) => ({
  saveVersion: 1,
  progressVersion: 2,
  updatedAt: serverTimestamp(),
  progress: { ...progress(), ...progressOver },
  ...over,
});

const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);
const mapOf = (n: number, value: (i: number) => unknown): Record<string, unknown> =>
  Object.fromEntries(range(n).map((i) => [`k${i}`, value(i)]));

describe('users/{uid} cloud save', () => {
  test('the owner creates, reads and overwrites a valid save', async () => {
    const db = asAlice();
    await assertSucceeds(setDoc(doc(db, 'users', ALICE), save()));
    await assertSucceeds(getDoc(doc(db, 'users', ALICE)));
    await assertSucceeds(setDoc(doc(db, 'users', ALICE), save({}, { level: 13 })));
  });

  test('the save may carry the account’s own verified email', async () => {
    await assertSucceeds(setDoc(doc(asAlice(), 'users', ALICE), save({ email: ALICE_EMAIL })));
  });

  test('another email, an unverified email or no token email is refused', async () => {
    await assertFails(setDoc(doc(asAlice(), 'users', ALICE), save({ email: 'eve@example.com' })));
    await assertFails(
      setDoc(
        doc(asAlice({ email: ALICE_EMAIL, email_verified: false }), 'users', ALICE),
        save({ email: ALICE_EMAIL }),
      ),
    );
    await assertFails(setDoc(doc(asAlice({}), 'users', ALICE), save({ email: ALICE_EMAIL })));
    await assertFails(setDoc(doc(asAlice(), 'users', ALICE), save({ email: 42 })));
  });

  test('guests and other users can neither read nor write it', async () => {
    await seed(`users/${ALICE}`, { saveVersion: 1 });
    await assertFails(getDoc(doc(asGuest(), 'users', ALICE)));
    await assertFails(getDoc(doc(asBob(), 'users', ALICE)));
    await assertFails(setDoc(doc(asGuest(), 'users', ALICE), save()));
    await assertFails(setDoc(doc(asBob(), 'users', ALICE), save()));
  });

  test('nobody lists the users collection', async () => {
    await assertFails(getDocs(collection(asAlice(), 'users')));
  });

  test('the owner cannot delete it (deleteMyAccount does)', async () => {
    await seed(`users/${ALICE}`, { saveVersion: 1 });
    await assertFails(deleteDoc(doc(asAlice(), 'users', ALICE)));
  });

  test('updatedAt must be the server time', async () => {
    await assertFails(
      setDoc(doc(asAlice(), 'users', ALICE), save({ updatedAt: Timestamp.fromMillis(Date.now()) })),
    );
    await assertFails(setDoc(doc(asAlice(), 'users', ALICE), save({ updatedAt: Date.now() })));
  });

  test('a newer saveVersion is never overwritten by an older one', async () => {
    const db = asAlice();
    await assertSucceeds(setDoc(doc(db, 'users', ALICE), save({ saveVersion: 2 })));
    await assertFails(setDoc(doc(db, 'users', ALICE), save({ saveVersion: 1 })));
    await assertSucceeds(setDoc(doc(db, 'users', ALICE), save({ saveVersion: 2 })));
    await assertSucceeds(setDoc(doc(db, 'users', ALICE), save({ saveVersion: 3 })));
  });

  test('top-level keys are exactly the contract’s', async () => {
    const db = asAlice();
    await assertFails(setDoc(doc(db, 'users', ALICE), save({ lastOpenAt: 1 })));
    await assertFails(setDoc(doc(db, 'users', ALICE), save({ entitlements: { vip: true } })));
    for (const key of ['saveVersion', 'progressVersion', 'updatedAt', 'progress']) {
      const data: Record<string, unknown> = save();
      delete data[key];
      await assertFails(setDoc(doc(db, 'users', ALICE), data));
    }
  });

  test('progress keys are exactly the contract’s', async () => {
    const db = asAlice();
    await assertFails(setDoc(doc(db, 'users', ALICE), save({}, { sessionCount: 4 })));
    for (const key of Object.keys(progress())) {
      const p = progress();
      delete p[key];
      await assertFails(setDoc(doc(db, 'users', ALICE), save({ progress: p })));
    }
  });

  const invalid: [string, Record<string, unknown>, Record<string, unknown>][] = [
    ['saveVersion 0', { saveVersion: 0 }, {}],
    ['saveVersion float', { saveVersion: 1.5 }, {}],
    ['saveVersion string', { saveVersion: '1' }, {}],
    ['progressVersion string', { progressVersion: '2' }, {}],
    ['progress not a map', { progress: 'x' }, {}],
    ['installDate not a date key', {}, { installDate: '2026/11/01' }],
    ['level 0', {}, { level: 0 }],
    ['level over 100000', {}, { level: 100001 }],
    ['level float', {}, { level: 1.5 }],
    ['level string', {}, { level: '12' }],
    ['stars value 4', {}, { stars: { '1': 4 } }],
    ['stars value 0', {}, { stars: { '1': 0 } }],
    ['stars value string', {}, { stars: { '1': '3' } }],
    ['stars not a map', {}, { stars: [3] }],
    ['stars over 1000 keys', {}, { stars: mapOf(1001, () => 1) }],
    ['album not a list', {}, { album: { a: 1 } }],
    ['album over 1000', {}, { album: range(1001) }],
    ['albumRewards over 100', {}, { albumRewards: range(101) }],
    ['coins negative', {}, { coins: -1 }],
    ['coins over the cap', {}, { coins: 10_000_001 }],
    ['coins float', {}, { coins: 1.5 }],
    ['hints negative', {}, { hints: -1 }],
    ['hints string', {}, { hints: '3' }],
    ['extraPunches over the cap', {}, { extraPunches: 10_000_001 }],
    ['streak negative', {}, { streak: -1 }],
    ['streak over 100000', {}, { streak: 100001 }],
    ['bestStreak over 100000', {}, { bestStreak: 100001 }],
    ['lastDailyDate bad', {}, { lastDailyDate: 'yesterday' }],
    ['dailyHistory not a map', {}, { dailyHistory: [] }],
    [
      'dailyHistory over 400 keys',
      {},
      { dailyHistory: mapOf(401, () => ({ a: 1, s: 1, v: false })) },
    ],
    ['giftDayIndex 7', {}, { giftDayIndex: 7 }],
    ['giftDayIndex negative', {}, { giftDayIndex: -1 }],
    ['lastGiftDate number', {}, { lastGiftDate: 20261201 }],
    ['ownedSkins over 32', {}, { ownedSkins: range(33).map((i) => `s${i}`) }],
    ['ownedSkins not a list', {}, { ownedSkins: 'kraft' }],
    ['activeSkin empty', {}, { activeSkin: '' }],
    ['activeSkin over 32 chars', {}, { activeSkin: 'x'.repeat(33) }],
    ['ownedShapes over 32', {}, { ownedShapes: range(33).map((i) => `s${i}`) }],
    ['activeShape number', {}, { activeShape: 1 }],
    ['tutorialDone string', {}, { tutorialDone: 'yes' }],
    ['processedTransactions over 500', {}, { processedTransactions: range(501).map(String) }],
  ];
  for (const [name, top, p] of invalid) {
    test(`refuses ${name}`, async () => {
      await assertFails(setDoc(doc(asAlice(), 'users', ALICE), save(top, p)));
    });
  }

  test('accepts the range edges', async () => {
    await assertSucceeds(
      setDoc(
        doc(asAlice(), 'users', ALICE),
        save(
          {},
          {
            level: 100000,
            coins: 10_000_000,
            hints: 0,
            extraPunches: 10_000_000,
            streak: 100000,
            bestStreak: 0,
            giftDayIndex: 6,
            lastDailyDate: null,
            lastGiftDate: '2026-12-01',
            stars: mapOf(1000, (i) => (i % 3) + 1),
            album: range(1000),
            albumRewards: range(100),
            dailyHistory: mapOf(400, () => ({ a: 1, s: 1, v: false })),
            ownedSkins: range(32).map((i) => `s${i}`),
            activeSkin: 'x'.repeat(32),
            processedTransactions: range(500).map(String),
          },
        ),
      ),
    );
  });
});

describe('users/{uid}/grants', () => {
  const grantPath = `users/${ALICE}/grants/GPA.1`;
  const grant = (applied: boolean) => ({
    productId: 'coins_500',
    coins: 500,
    hints: 0,
    extraPunches: 0,
    removeAds: false,
    applied,
    createdAt: Timestamp.fromMillis(Date.parse('2026-12-01T00:00:00Z')),
  });

  test('the owner reads and lists their grants; others cannot', async () => {
    await seed(grantPath, grant(false));
    await assertSucceeds(getDoc(doc(asAlice(), grantPath)));
    await assertSucceeds(getDocs(collection(asAlice(), `users/${ALICE}/grants`)));
    await assertFails(getDoc(doc(asBob(), grantPath)));
    await assertFails(getDocs(collection(asBob(), `users/${ALICE}/grants`)));
    await assertFails(getDoc(doc(asGuest(), grantPath)));
  });

  test('the owner marks a grant applied, once', async () => {
    await seed(grantPath, grant(false));
    await assertSucceeds(updateDoc(doc(asAlice(), grantPath), { applied: true }));
    await assertFails(updateDoc(doc(asAlice(), grantPath), { applied: true }));
    await assertFails(updateDoc(doc(asAlice(), grantPath), { applied: false }));
  });

  test('nothing but applied may change', async () => {
    await seed(grantPath, grant(false));
    await assertFails(updateDoc(doc(asAlice(), grantPath), { applied: true, coins: 5000 }));
    await assertFails(updateDoc(doc(asAlice(), grantPath), { coins: 5000 }));
    await assertFails(updateDoc(doc(asAlice(), grantPath), { applied: true, extra: 1 }));
    await assertFails(updateDoc(doc(asAlice(), grantPath), { applied: 'yes' }));
  });

  test('another user cannot mark it applied', async () => {
    await seed(grantPath, grant(false));
    await assertFails(updateDoc(doc(asBob(), grantPath), { applied: true }));
  });

  test('clients never create or delete grants', async () => {
    await assertFails(setDoc(doc(asAlice(), grantPath), grant(false)));
    await seed(grantPath, grant(false));
    await assertFails(deleteDoc(doc(asAlice(), grantPath)));
  });
});

describe('leaderboards', () => {
  const entry = (uid: string, actions: number, ms: number) => ({
    uid,
    actions,
    stars: 3,
    displayName: 'Ada L.',
    region: 'GB',
    createdAt: Timestamp.fromMillis(ms),
    verified: true,
  });

  test('anyone reads entries, the ranked top list and a count', async () => {
    await seed(`leaderboards/2026-12-01/entries/${ALICE}`, entry(ALICE, 6, 1000));
    await seed(`leaderboards/2026-12-01/entries/${BOB}`, entry(BOB, 7, 900));
    for (const db of [asGuest(), asBob()]) {
      const entries = collection(db, 'leaderboards/2026-12-01/entries');
      await assertSucceeds(getDoc(doc(db, `leaderboards/2026-12-01/entries/${ALICE}`)));
      await assertSucceeds(
        getDocs(query(entries, orderBy('actions', 'asc'), orderBy('createdAt', 'asc'), limit(50))),
      );
      await assertSucceeds(getCountFromServer(query(entries, where('actions', '<', 7))));
    }
  });

  test('clients never write entries, not even their own', async () => {
    const path = `leaderboards/2026-12-01/entries/${ALICE}`;
    await assertFails(setDoc(doc(asAlice(), path), entry(ALICE, 1, 1)));
    await assertFails(setDoc(doc(asGuest(), path), entry(ALICE, 1, 1)));
    await assertFails(setDoc(doc(asAlice(), 'leaderboards/2026-12-01'), { x: 1 }));
    await seed(path, entry(ALICE, 6, 1000));
    await assertFails(updateDoc(doc(asAlice(), path), { actions: 1 }));
    await assertFails(deleteDoc(doc(asAlice(), path)));
  });
});

describe('everything else', () => {
  test('function-only rate limits are closed to clients', async () => {
    const path = `rateLimits/${ALICE}/days/2026-12-01`;
    await seed(path, { count: 1 });
    await assertFails(getDoc(doc(asAlice(), path)));
    await assertFails(setDoc(doc(asAlice(), path), { count: 0 }));
    await assertFails(deleteDoc(doc(asAlice(), path)));
  });

  test('unknown collections and other user subcollections are closed', async () => {
    await assertFails(getDoc(doc(asAlice(), 'config/app')));
    await assertFails(setDoc(doc(asAlice(), 'config/app'), { a: 1 }));
    await assertFails(setDoc(doc(asAlice(), `users/${ALICE}/notes/1`), { a: 1 }));
    await assertFails(getDoc(doc(asAlice(), `users/${ALICE}/notes/1`)));
  });
});
