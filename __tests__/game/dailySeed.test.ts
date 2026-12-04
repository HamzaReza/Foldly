import { STREAK_CHEST } from '../../src/config/economy';
import {
  chestCountdown,
  DAILY_HISTORY_MAX,
  dailyStatus,
  displayStreak,
  getDailyLevel,
  isDailyScorable,
  nextStreak,
  pruneDailyHistory,
  type DailyRecord,
} from '../../src/game/dailySeed';
import {
  applyDailyWin,
  createDefaultProgress,
  type ProgressState,
} from '../../src/state/progressModel';
import {
  addDays,
  daysBetween,
  isDateKey,
  localDateKey,
  msUntilNextLocalMidnight,
} from '../../src/utils/date';
import { encodeLevel, generateDailyLevel } from '../../shared/fold';

const NOW = new Date(2026, 11, 4, 12, 0).getTime();
const fresh = (patch: Partial<ProgressState> = {}): ProgressState => ({
  ...createDefaultProgress(NOW),
  ...patch,
});

/** The local date key of an instant in a given IANA time zone. */
const keyIn = (instant: number, timeZone: string): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(instant));

const win = (state: ProgressState, dateKey: string, actions = 8) =>
  applyDailyWin(state, { dateKey, actions, stars: 2 });

describe('date keys', () => {
  test('local keys, validation and calendar arithmetic', () => {
    expect(localDateKey(NOW)).toBe('2026-12-04');
    expect(isDateKey('2026-02-28')).toBe(true);
    expect(isDateKey('2026-02-30')).toBe(false);
    expect(isDateKey('2026-2-3')).toBe(false);
    expect(isDateKey(20261204)).toBe(false);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    // DST changes never shift a calendar step.
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(addDays('2026-10-25', 1)).toBe('2026-10-26');
    expect(daysBetween('2026-12-04', '2027-01-03')).toBe(30);
    expect(daysBetween('2026-12-04', '2026-12-01')).toBe(-3);
  });

  test('time until local midnight', () => {
    expect(msUntilNextLocalMidnight(new Date(2026, 11, 4, 23, 59, 0).getTime())).toBe(60_000);
    expect(msUntilNextLocalMidnight(new Date(2026, 11, 4, 0, 0, 0).getTime())).toBe(86_400_000);
  });
});

describe('daily level (spec §7.8)', () => {
  test('the same date always gives the same level, the generator’s daily level', () => {
    const a = getDailyLevel('2026-12-04');
    expect(getDailyLevel('2026-12-04')).toBe(a);
    expect(encodeLevel(a)).toBe(encodeLevel(generateDailyLevel('2026-12-04')));
    expect([a.w, a.h]).toEqual([6, 7]);
  });

  test('different dates give different levels; bad keys are refused', () => {
    expect(encodeLevel(getDailyLevel('2026-12-05'))).not.toBe(
      encodeLevel(getDailyLevel('2026-12-04')),
    );
    expect(() => getDailyLevel('2026-13-01')).toThrow();
  });
});

describe('daily scoring and streak', () => {
  test('first win of a date is scored; later wins that day are practice', () => {
    const first = win(fresh(), '2026-12-04', 9);
    expect(first.scored).toBe(true);
    expect(first.streak).toBe(1);
    expect(first.coins).toBe(42);
    expect(first.state.coins).toBe(142);
    expect(first.state.dailyHistory['2026-12-04']).toEqual({
      actions: 9,
      stars: 2,
      verified: false,
    });
    expect(dailyStatus(first.state.dailyHistory, '2026-12-04')).toBe('done');
    expect(dailyStatus(first.state.dailyHistory, '2026-12-05')).toBe('open');

    const practice = win(first.state, '2026-12-04', 6);
    expect(practice.scored).toBe(false);
    expect(practice.coins).toBe(0);
    expect(practice.state).toBe(first.state);
  });

  test('consecutive days extend the streak; best streak follows', () => {
    let s = fresh();
    for (let i = 0; i < 5; i++) s = win(s, addDays('2026-12-01', i)).state;
    expect([s.streak, s.bestStreak, s.lastDailyDate]).toEqual([5, 5, '2026-12-05']);
    expect(displayStreak(s, '2026-12-05')).toBe(5);
    expect(displayStreak(s, '2026-12-06')).toBe(5);
  });

  test('a missed day shows 0 and the next daily restarts at 1; best streak is kept', () => {
    let s = fresh();
    for (let i = 0; i < 3; i++) s = win(s, addDays('2026-12-01', i)).state;
    expect(displayStreak(s, '2026-12-05')).toBe(0);
    const after = win(s, '2026-12-05');
    expect(after.streak).toBe(1);
    expect([after.state.streak, after.state.bestStreak]).toEqual([1, 3]);
  });

  test('a time-zone change only matters through the date keys', () => {
    // Daily at 22:00 in New York on Dec 4, then 20 hours later in Tokyo: Dec 6 there.
    const ny = Date.UTC(2026, 11, 5, 3, 0); // 22:00 Dec 4 in New York
    const first = keyIn(ny, 'America/New_York');
    const tokyo = keyIn(ny + 20 * 3_600_000, 'Asia/Tokyo');
    expect([first, tokyo]).toEqual(['2026-12-04', '2026-12-06']);
    const s = win(fresh(), first).state;
    expect(win(s, tokyo).streak).toBe(1);

    // Flying west the next morning: Tokyo Dec 5 08:00, then Honolulu, where it is still Dec 4.
    const t0 = Date.UTC(2026, 11, 4, 23, 0); // 08:00 Dec 5 in Tokyo
    const inTokyo = keyIn(t0, 'Asia/Tokyo');
    const inHonolulu = keyIn(t0 + 9 * 3_600_000, 'Pacific/Honolulu');
    expect([inTokyo, inHonolulu]).toEqual(['2026-12-05', '2026-12-04']);
    const withTokyo = win(win(fresh(), '2026-12-04').state, inTokyo).state;
    expect(withTokyo.streak).toBe(2);
    // Dec 4 again in Honolulu: already behind the last scored date, so practice, streak kept.
    const replay = win(withTokyo, inHonolulu);
    expect(replay.scored).toBe(false);
    expect(displayStreak(withTokyo, inHonolulu)).toBe(2);
    // The next Honolulu day (Dec 5) is also already scored: practice again.
    expect(win(withTokyo, addDays(inHonolulu, 1)).scored).toBe(false);
    expect(win(withTokyo, '2026-12-06').streak).toBe(3);
  });

  test('a clock set backwards neither scores old dates nor resets the streak', () => {
    let s = fresh();
    for (let i = 0; i < 4; i++) s = win(s, addDays('2026-12-01', i)).state;
    const back = '2026-11-20';
    expect(isDailyScorable(s, back)).toBe(false);
    const outcome = win(s, back);
    expect(outcome.scored).toBe(false);
    expect(outcome.state).toBe(s);
    expect(displayStreak(s, back)).toBe(4);
    // Clock restored: the streak continues from where it was.
    expect(win(s, '2026-12-05').streak).toBe(5);
  });

  test('nextStreak and invalid keys', () => {
    const state = { streak: 3, bestStreak: 3, lastDailyDate: '2026-12-04' };
    expect(nextStreak(state, '2026-12-05')).toBe(4);
    expect(nextStreak(state, '2026-12-07')).toBe(1);
    expect(nextStreak({ ...state, lastDailyDate: null }, '2026-12-05')).toBe(1);
    expect(isDailyScorable({ ...state, dailyHistory: {} }, 'tomorrow')).toBe(false);
  });

  test('streak bonus: 2 coins per streak day, capped at 20', () => {
    let s = fresh();
    const coins: number[] = [];
    for (let i = 0; i < 12; i++) {
      const out = win(s, addDays('2026-12-01', i));
      coins.push(out.coins);
      s = out.state;
    }
    expect(coins).toEqual([42, 44, 46, 48, 50, 52, 54, 56, 58, 60, 60, 60]);
  });

  test('every 7th consecutive day opens the chest, in the same update', () => {
    let s = fresh();
    const chests: (object | null)[] = [];
    for (let i = 0; i < 14; i++) {
      const before = s.hints;
      const out = win(s, addDays('2026-12-01', i));
      chests.push(out.chest);
      if (out.chest !== null) expect(out.state.hints).toBe(before + STREAK_CHEST.hints);
      s = out.state;
    }
    expect(chests.map((c, i) => (c === null ? null : i + 1)).filter((d) => d !== null)).toEqual([
      7, 14,
    ]);
  });

  test('chest countdown counts today while it is open', () => {
    const base = { bestStreak: 6, lastDailyDate: '2026-12-04' };
    expect(chestCountdown({ ...base, streak: 6 }, '2026-12-05')).toBe(1);
    expect(chestCountdown({ ...base, streak: 7 }, '2026-12-04')).toBe(7);
    expect(chestCountdown({ ...base, streak: 3 }, '2026-12-09')).toBe(7);
  });

  test('history keeps the newest 400 days', () => {
    const history: Record<string, DailyRecord> = {};
    for (let i = 0; i < DAILY_HISTORY_MAX + 5; i++) {
      history[addDays('2025-01-01', i)] = { actions: 7, stars: 3, verified: false };
    }
    const pruned = pruneDailyHistory(history);
    const keys = Object.keys(pruned).sort();
    expect(keys).toHaveLength(DAILY_HISTORY_MAX);
    expect(keys[0]).toBe(addDays('2025-01-01', 5));
  });
});
