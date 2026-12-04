/** submitDailyScore and deleteMyAccount end to end on the auth, firestore and functions emulators. */
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';

import { utcDateKey } from '../../src/logic/daily';
import { addDays } from '../../src/shared/date';
import {
  generateDailyLevel,
  solveLevel,
  starsFor,
  toReplayAction,
  type ReplayAction,
} from '../../src/shared/fold';
import { adminAuth, call, clearFirestore, db, signIn } from './helpers';

const today = utcDateKey(Date.now());
let best: ReplayAction[];
let par = 0;

before(async () => {
  await clearFirestore();
  const level = generateDailyLevel(today);
  par = level.parActions;
  const solved = solveLevel(level);
  assert.equal(solved.status, 'solved');
  best = solved.actions.map(toReplayAction);
});

describe('submitDailyScore', () => {
  test('requires sign-in', async () => {
    const r = await call('submitDailyScore', { dateKey: today, actions: best, region: null });
    assert.equal(r.ok, false);
    assert.equal(!r.ok && r.status, 'UNAUTHENTICATED');
  });

  test('rejects a malformed payload or a date outside the window', async () => {
    const token = await signIn('dailyBad', 'Bad Actor');
    const shape = await call('submitDailyScore', { dateKey: 'today', actions: best }, token);
    assert.equal(!shape.ok && shape.status, 'INVALID_ARGUMENT');
    const old = await call(
      'submitDailyScore',
      { dateKey: addDays(today, -2), actions: best, region: null },
      token,
    );
    assert.equal(!old.ok && old.status, 'INVALID_ARGUMENT');
    assert.deepEqual(!old.ok && old.details, { reason: 'date' });
  });

  test('keeps the best verified entry and limits submissions to 5 a day', async () => {
    const uid = 'dailyAda';
    const token = await signIn(uid, 'Ada Lovelace');
    const slower: ReplayAction[] = [['h'], ['h'], ...best];
    const entryRef = db.doc(`leaderboards/${today}/entries/${uid}`);

    // 1: accepted.
    const first = await call(
      'submitDailyScore',
      { dateKey: today, actions: slower, region: 'GB' },
      token,
    );
    assert.deepEqual(first, {
      ok: true,
      result: {
        status: 'accepted',
        actions: best.length + 2,
        stars: starsFor(best.length + 2, par),
      },
    });
    const stored = (await entryRef.get()).data();
    assert.equal(stored?.uid, uid);
    assert.equal(stored?.actions, best.length + 2);
    assert.equal(stored?.displayName, 'Ada L.');
    assert.equal(stored?.region, 'GB');
    assert.equal(stored?.verified, true);
    assert.ok(stored?.createdAt);

    // 2: the same score again is not better and keeps the stored entry.
    const again = await call(
      'submitDailyScore',
      { dateKey: today, actions: slower, region: 'xx' },
      token,
    );
    assert.equal(again.ok && (again.result as { status: string }).status, 'notBetter');
    assert.equal((await entryRef.get()).data()?.region, 'GB');

    // 3: an invalid replay is refused (and still counts).
    const bad = await call(
      'submitDailyScore',
      { dateKey: today, actions: best.slice(0, 1), region: null },
      token,
    );
    assert.equal(!bad.ok && bad.status, 'INVALID_ARGUMENT');
    assert.deepEqual(!bad.ok && bad.details, { reason: 'not_won' });

    // 4: fewer actions replace the entry; an invalid region is stored as null.
    const better = await call(
      'submitDailyScore',
      { dateKey: today, actions: best, region: 'gb' },
      token,
    );
    assert.equal(better.ok, true);
    assert.equal(better.ok && (better.result as { status: string }).status, 'accepted');
    assert.equal(better.ok && (better.result as { actions: number }).actions, best.length);
    assert.equal(
      better.ok && (better.result as { stars: number }).stars,
      starsFor(best.length, par),
    );
    assert.equal((await entryRef.get()).data()?.actions, best.length);
    assert.equal((await entryRef.get()).data()?.region, null);

    // 5: still allowed, returns the stored best.
    const fifth = await call(
      'submitDailyScore',
      { dateKey: today, actions: slower, region: null },
      token,
    );
    assert.deepEqual(fifth, {
      ok: true,
      result: { status: 'notBetter', actions: best.length, stars: starsFor(best.length, par) },
    });

    // 6: over the limit.
    const sixth = await call(
      'submitDailyScore',
      { dateKey: today, actions: best, region: null },
      token,
    );
    assert.equal(!sixth.ok && sixth.status, 'RESOURCE_EXHAUSTED');
  });

  test('a player without a name shows as Player', async () => {
    const token = await signIn('dailyNoName');
    const r = await call(
      'submitDailyScore',
      { dateKey: today, actions: best, region: null },
      token,
    );
    assert.equal(r.ok, true);
    assert.equal(
      (await db.doc(`leaderboards/${today}/entries/dailyNoName`).get()).data()?.displayName,
      'Player',
    );
  });
});

describe('deleteMyAccount', () => {
  test('requires sign-in', async () => {
    const r = await call('deleteMyAccount', {});
    assert.equal(!r.ok && r.status, 'UNAUTHENTICATED');
  });

  test('deletes only the caller’s data and Auth user', async () => {
    const uid = 'deleteMe';
    const other = 'keepMe';
    const token = await signIn(uid, 'Del Me', 'del@example.com');
    await signIn(other, 'Keep Me');
    const yesterday = addDays(today, -1);
    const oldDay = addDays(today, -30);
    const batch = db.batch();
    batch.set(db.doc(`users/${uid}`), { saveVersion: 1 });
    batch.set(db.doc(`users/${uid}/grants/GPA.1`), { productId: 'coins_500', applied: true });
    batch.set(db.doc(`users/${uid}/grants/refund_GPA.1`), {
      productId: 'coins_500',
      applied: false,
    });
    batch.set(db.doc(`leaderboards/${today}/entries/${uid}`), { uid, actions: 5 });
    batch.set(db.doc(`leaderboards/${oldDay}/entries/${uid}`), { uid, actions: 9 });
    batch.set(db.doc(`rateLimits/${uid}/days/${yesterday}`), { count: 1 });
    batch.set(db.doc(`leaderboards/${yesterday}/entries/${uid}`), { actions: 7 });
    batch.set(db.doc(`users/${other}`), { saveVersion: 1 });
    batch.set(db.doc(`users/${other}/grants/GPA.2`), { productId: 'coins_500', applied: false });
    batch.set(db.doc(`leaderboards/${today}/entries/${other}`), { uid: other, actions: 6 });
    batch.set(db.doc(`rateLimits/${other}/days/${today}`), { count: 2 });
    await batch.commit();

    const r = await call('deleteMyAccount', {}, token);
    assert.deepEqual(r, { ok: true, result: { ok: true } });

    for (const path of [
      `users/${uid}`,
      `users/${uid}/grants/GPA.1`,
      `users/${uid}/grants/refund_GPA.1`,
      `leaderboards/${today}/entries/${uid}`,
      `leaderboards/${oldDay}/entries/${uid}`,
      `leaderboards/${yesterday}/entries/${uid}`,
      `rateLimits/${uid}/days/${yesterday}`,
    ]) {
      assert.equal((await db.doc(path).get()).exists, false, path);
    }
    await assert.rejects(adminAuth.getUser(uid), { code: 'auth/user-not-found' });

    for (const path of [
      `users/${other}`,
      `users/${other}/grants/GPA.2`,
      `leaderboards/${today}/entries/${other}`,
      `rateLimits/${other}/days/${today}`,
    ]) {
      assert.equal((await db.doc(path).get()).exists, true, path);
    }
    assert.equal((await adminAuth.getUser(other)).uid, other);
  });

  test('is idempotent: a retry with a still-valid token succeeds', async () => {
    const token = await signIn('deleteTwice');
    assert.deepEqual(await call('deleteMyAccount', {}, token), { ok: true, result: { ok: true } });
    assert.deepEqual(await call('deleteMyAccount', {}, token), { ok: true, result: { ok: true } });
  });
});
