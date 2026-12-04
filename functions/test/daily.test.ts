import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  DEFAULT_DISPLAY_NAME,
  displayNameFrom,
  isBetterScore,
  isInSubmitWindow,
  normalizeRegion,
  parseSubmitInput,
  scoreReplay,
  storedScore,
  utcDateKey,
} from '../src/logic/daily';
import { MAX_REPLAY_ACTIONS } from '../src/shared/fold';

const WIN = [
  ['f', 0, 1, 0],
  ['p', 0, 0],
  ['p', 3, 6],
  ['f', 1, 5, 0],
  ['f', 0, 2, 0],
  ['p', 0, 0],
];
const DATE = '2026-12-01';
const at = (iso: string): number => Date.parse(iso);

describe('parseSubmitInput', () => {
  test('accepts the contract payload', () => {
    assert.deepEqual(parseSubmitInput({ dateKey: DATE, actions: WIN, region: 'PK' }), {
      dateKey: DATE,
      actions: WIN,
      region: 'PK',
    });
  });
  test('region is optional and anything but two capital letters becomes null', () => {
    assert.equal(parseSubmitInput({ dateKey: DATE, actions: WIN })?.region, null);
    for (const region of ['pk', 'PAK', 'P', 12, null, 'P1', ' PK']) {
      assert.equal(parseSubmitInput({ dateKey: DATE, actions: WIN, region })?.region, null);
    }
    assert.equal(normalizeRegion('DE'), 'DE');
  });
  test('rejects a bad shape or date', () => {
    for (const bad of [
      null,
      'x',
      [],
      { actions: WIN },
      { dateKey: '2026-02-30', actions: WIN },
      { dateKey: '2026-1-01', actions: WIN },
      { dateKey: 20261201, actions: WIN },
      { dateKey: DATE, actions: 'f' },
      { dateKey: DATE, actions: [] },
      { dateKey: DATE, actions: Array.from({ length: MAX_REPLAY_ACTIONS + 1 }, () => ['h']) },
    ]) {
      assert.equal(parseSubmitInput(bad), null, JSON.stringify(bad));
    }
  });
});

describe('date window', () => {
  test('utcDateKey uses the UTC date', () => {
    assert.equal(utcDateKey(at('2026-12-01T23:59:59Z')), '2026-12-01');
    assert.equal(utcDateKey(at('2026-12-02T00:00:00Z')), '2026-12-02');
  });
  test('the UTC day and one day either side are open', () => {
    const now = at('2026-12-02T12:00:00Z');
    assert.equal(isInSubmitWindow('2026-12-01', now), true);
    assert.equal(isInSubmitWindow('2026-12-02', now), true);
    assert.equal(isInSubmitWindow('2026-12-03', now), true);
    assert.equal(isInSubmitWindow('2026-11-30', now), false);
    assert.equal(isInSubmitWindow('2026-12-04', now), false);
    assert.equal(isInSubmitWindow('nope', now), false);
  });
  test('crosses month and year ends', () => {
    assert.equal(isInSubmitWindow('2026-12-31', at('2027-01-01T00:30:00Z')), true);
    assert.equal(isInSubmitWindow('2027-01-01', at('2026-12-31T23:30:00Z')), true);
  });
});

describe('scoreReplay', () => {
  test('a win scores its actions and stars', () => {
    assert.deepEqual(scoreReplay(DATE, WIN), { ok: true, actions: 6, stars: 3 });
  });
  test('hints and undos count as actions', () => {
    assert.deepEqual(scoreReplay(DATE, [['h'], WIN[0], ['u'], ...WIN]), {
      ok: true,
      actions: 9,
      stars: 2,
    });
  });
  test('an unfinished replay does not score', () => {
    assert.deepEqual(scoreReplay(DATE, WIN.slice(0, 3)), { ok: false, reason: 'not_won' });
  });
  test('illegal, malformed or over-cap replays do not score', () => {
    assert.equal(scoreReplay(DATE, [['x']]).ok, false);
    assert.deepEqual(scoreReplay(DATE, [['u']]), { ok: false, reason: 'nothing_to_undo' });
    assert.deepEqual(
      scoreReplay(DATE, [
        ['p', 0, 0],
        ['p', 1, 0],
        ['p', 2, 0],
        ['p', 3, 0],
      ]),
      { ok: false, reason: 'over_cap' },
    );
    assert.deepEqual(scoreReplay(DATE, [...WIN, ['h']]), { ok: false, reason: 'after_win' });
    assert.deepEqual(scoreReplay(DATE, [['f', 0, 99, 0]]), { ok: false, reason: 'illegal_fold' });
  });
  test('the replay only wins on its own date', () => {
    assert.equal(scoreReplay('2026-12-02', WIN).ok, false);
  });
});

describe('displayNameFrom', () => {
  test('first name plus last initial', () => {
    assert.equal(displayNameFrom('Ada Lovelace'), 'Ada L.');
    assert.equal(displayNameFrom('  Grace   Brewster  Hopper '), 'Grace H.');
    assert.equal(displayNameFrom('jane doe'), 'jane D.');
    assert.equal(displayNameFrom('Émile Zola'), 'Émile Z.');
    assert.equal(displayNameFrom('Мария Иванова'), 'Мария И.');
  });
  test('a single name stays alone', () => {
    assert.equal(displayNameFrom('Cher'), 'Cher');
    assert.equal(displayNameFrom('山田太郎'), '山田太郎');
  });
  test('no name gives Player', () => {
    for (const v of [undefined, null, '', '   ', 42, {}, '​']) {
      assert.equal(displayNameFrom(v), DEFAULT_DISPLAY_NAME);
    }
  });
  test('the first name is capped and control characters dropped', () => {
    assert.equal(displayNameFrom(`${'a'.repeat(40)} B`), `${'a'.repeat(20)} B.`);
    assert.equal(displayNameFrom('Ada\u0000 Lovelace'), 'Ada L.');
  });
  test('a non-letter last word adds no initial', () => {
    assert.equal(displayNameFrom('Ada 123'), 'Ada');
  });
});

describe('best entry', () => {
  test('only strictly fewer actions replace an entry', () => {
    assert.equal(isBetterScore(6, null), true);
    assert.equal(isBetterScore(5, { actions: 6, stars: 3 }), true);
    assert.equal(isBetterScore(6, { actions: 6, stars: 3 }), false);
    assert.equal(isBetterScore(7, { actions: 6, stars: 3 }), false);
  });
  test('storedScore reads a stored entry', () => {
    assert.deepEqual(storedScore({ actions: 6, stars: 3, uid: 'x' }), { actions: 6, stars: 3 });
    assert.equal(storedScore(undefined), null);
    assert.equal(storedScore({ actions: '6', stars: 3 }), null);
  });
});
