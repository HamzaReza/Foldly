import {
  actionCount,
  applyLogged,
  createGame,
  currentStars,
  recordHint,
  restoreGame,
  undo,
  type Game,
} from '../../src/game/controller';
import { getDailyLevel } from '../../src/game/dailySeed';
import {
  chestProgress,
  compareMonths,
  completedInMonth,
  dailyShareText,
  daysInMonth,
  earliestMonth,
  formatDateKey,
  monthGrid,
  monthOf,
  rewardLines,
  shiftMonth,
  weekdayOf,
} from '../../src/ui/daily/dailyView';
import { solveLevel, toReplayAction, validateReplay } from '../../shared/fold';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const TODAY = '2026-12-04';
/** `DAILY_LEVEL_NUMBER` in usePlaySession (that module needs Skia, which Jest cannot load). */
const DAILY_LEVEL_NUMBER = 0;

/** Plays today's daily with the solver's solution, asking for a hint before the first action. */
function solvedDaily(): Game {
  const level = getDailyLevel(TODAY);
  const solution = solveLevel(level);
  expect(solution.status).toBe('solved');
  let g: Game | null = recordHint(createGame(DAILY_LEVEL_NUMBER, level));
  for (const action of solution.actions) g = applyLogged(g!, toReplayAction(action));
  return g!;
}

describe('daily replay (checked by the server in Phase 3)', () => {
  test('the scored log validates with the shared engine, hints counted as actions', () => {
    const g = solvedDaily();
    expect(g.won).toBe(true);
    expect(g.log[0]).toEqual(['h']);
    const result = validateReplay(getDailyLevel(TODAY), { actions: g.log });
    expect(result).toEqual({
      ok: true,
      actions: actionCount(g),
      punches: g.punches,
      won: true,
    });
  });

  test('a daily in progress resumes from its log (no Extra Punches)', () => {
    const level = getDailyLevel(TODAY);
    const solution = solveLevel(level);
    let g: Game = createGame(DAILY_LEVEL_NUMBER, level);
    g = applyLogged(g, toReplayAction(solution.actions[0]!))!;
    g = recordHint(g);
    g = undo(g)!.game;
    const restored = restoreGame(DAILY_LEVEL_NUMBER, level, {
      level: DAILY_LEVEL_NUMBER,
      extraPunches: 0,
      log: [...g.log],
    });
    expect(restored).not.toBeNull();
    expect(actionCount(restored!)).toBe(3);
    expect(restored!.state).toEqual(g.state);
    expect(restored!.extraPunches).toBe(0);
  });

  test('the share text shows stars, count and the emoji sequence without hints', () => {
    const g = solvedDaily();
    const text = dailyShareText({
      dateKey: TODAY,
      stars: currentStars(g),
      actionsText: `${actionCount(g)} actions`,
      replay: g.log,
    });
    const [header, seq] = text.split('\n');
    expect(header).toBe(
      `Foldly Daily ${TODAY} ${'⭐'.repeat(currentStars(g))} ${actionCount(g)} actions`,
    );
    expect(seq).toBe(
      g.log
        .filter((a) => a[0] !== 'h')
        .map((a) => (a[0] === 'f' ? '🟦' : '🟥'))
        .join(''),
    );
    // A lost replay still shares the header, with no trailing blank line.
    expect(
      dailyShareText({ dateKey: TODAY, stars: 2, actionsText: '9 actions', replay: undefined }),
    ).toBe(`Foldly Daily ${TODAY} ⭐⭐ 9 actions`);
  });
});

describe('daily calendar', () => {
  test('months are whole Monday-first weeks', () => {
    const december = monthOf(TODAY);
    expect(december).toEqual({ year: 2026, month: 12 });
    expect(daysInMonth(december)).toBe(31);
    expect(daysInMonth({ year: 2028, month: 2 })).toBe(29);
    expect(weekdayOf('2026-12-01')).toBe(1); // a Tuesday
    const weeks = monthGrid(december);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[0]).toEqual([
      null,
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      TODAY,
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(weeks.flat().filter((d) => d !== null)).toHaveLength(31);
  });

  test('month paging wraps the year and stops at the oldest completed day', () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(compareMonths({ year: 2026, month: 1 }, { year: 2025, month: 12 })).toBeGreaterThan(0);
    const record = { actions: 6, stars: 3 as const, verified: false };
    const history = { '2026-10-30': record, '2026-12-01': record, '2026-12-03': record };
    expect(earliestMonth(history, TODAY)).toEqual({ year: 2026, month: 10 });
    expect(earliestMonth({}, TODAY)).toEqual({ year: 2026, month: 12 });
    expect(completedInMonth(history, { year: 2026, month: 12 })).toBe(2);
  });

  test('date labels keep the calendar date whatever the time zone', () => {
    expect(formatDateKey(TODAY, 'en', { month: 'long', day: 'numeric' })).toBe('December 4');
  });
});

describe('day-7 chest card', () => {
  test('pips follow the shown streak; full on the day the chest opened', () => {
    expect(chestProgress(0, false)).toEqual({ filled: 0, remaining: 7, openedToday: false });
    expect(chestProgress(6, false)).toEqual({ filled: 6, remaining: 1, openedToday: false });
    expect(chestProgress(7, true)).toEqual({ filled: 7, remaining: 7, openedToday: true });
    // The day after the chest, before playing: a fresh cycle.
    expect(chestProgress(7, false)).toEqual({ filled: 0, remaining: 7, openedToday: false });
    expect(chestProgress(9, true)).toEqual({ filled: 2, remaining: 5, openedToday: false });
  });

  test('reward lines list only what the chest holds', () => {
    expect(rewardLines({ coins: 100, hints: 2, extraPunches: 1 })).toEqual([
      { key: 'win.coins', count: 100 },
      { key: 'daily.rewardHints', count: 2 },
      { key: 'daily.rewardExtraPunches', count: 1 },
    ]);
    expect(rewardLines({ coins: 0, hints: 1, extraPunches: 0 })).toEqual([
      { key: 'daily.rewardHints', count: 1 },
    ]);
  });
});
