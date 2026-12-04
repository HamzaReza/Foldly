/**
 * Cross-runtime determinism guard (spec §20.5): the app's engine must rebuild the golden daily and
 * score its committed replays exactly as recorded. Cloud Functions run the same fixture against
 * their copy of shared/fold (functions/test/golden.test.ts).
 */
import { levelKey, starsFor, validateReplay } from '@shared/fold';

import { getDailyLevel } from '@/game/dailySeed';

import golden from '../../shared/fixtures/dailyGolden.json';

describe('daily golden fixture', () => {
  const level = getDailyLevel(golden.dateKey);

  it('rebuilds the same daily level', () => {
    expect({
      w: level.w,
      h: level.h,
      punchCap: level.punchCap,
      parActions: level.parActions,
      key: levelKey(level),
      target: Array.from(level.target).join(''),
    }).toEqual(golden.level);
  });

  it.each(golden.cases.map((c) => [c.name, c] as const))('scores "%s" as recorded', (_, c) => {
    const r = validateReplay(level, { actions: c.actions });
    expect({
      ok: r.ok,
      won: r.won,
      actions: r.actions,
      punches: r.punches,
      reason: r.reason ?? null,
      stars: r.ok && r.won ? starsFor(r.actions, level.parActions) : null,
    }).toEqual(c.expected);
  });
});
