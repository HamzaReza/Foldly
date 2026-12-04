/**
 * Cross-runtime determinism guard (spec §20.5): the server's copy of the engine must rebuild the
 * same daily level and score the committed replays exactly as computed once with shared/fold.
 * The app runs the same fixture in __tests__/fold/dailyGolden.test.ts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { dailyLevel, scoreReplay } from '../src/logic/daily';
import { levelKey, starsFor, validateReplay } from '../src/shared/fold';

interface GoldenCase {
  name: string;
  actions: unknown[];
  expected: {
    ok: boolean;
    won: boolean;
    actions: number;
    punches: number;
    reason: string | null;
    stars: number | null;
  };
}

const golden = JSON.parse(
  readFileSync(join(__dirname, '..', '..', 'shared', 'fixtures', 'dailyGolden.json'), 'utf8'),
) as {
  dateKey: string;
  level: {
    w: number;
    h: number;
    punchCap: number;
    parActions: number;
    key: string;
    target: string;
  };
  cases: GoldenCase[];
};

test('the daily level matches the fixture', () => {
  const level = dailyLevel(golden.dateKey);
  assert.deepEqual(
    {
      w: level.w,
      h: level.h,
      punchCap: level.punchCap,
      parActions: level.parActions,
      key: levelKey(level),
      target: Array.from(level.target).join(''),
    },
    golden.level,
  );
});

for (const c of golden.cases) {
  test(`golden replay: ${c.name}`, () => {
    const level = dailyLevel(golden.dateKey);
    const r = validateReplay(level, { actions: c.actions });
    assert.deepEqual(
      {
        ok: r.ok,
        won: r.won,
        actions: r.actions,
        punches: r.punches,
        reason: r.reason ?? null,
        stars: r.ok && r.won ? starsFor(r.actions, level.parActions) : null,
      },
      c.expected,
    );
    const score = scoreReplay(golden.dateKey, c.actions);
    if (c.expected.stars !== null) {
      assert.deepEqual(score, { ok: true, actions: c.expected.actions, stars: c.expected.stars });
    } else {
      assert.equal(score.ok, false);
    }
  });
}

test('the fixture has at least one winning replay', () => {
  assert.ok(golden.cases.some((c) => c.expected.won));
});
