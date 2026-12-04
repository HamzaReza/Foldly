import { act } from '@testing-library/react-native';

import type { GameSnapshot } from '../../src/game/controller';
import {
  GAME_VERSION,
  resumeTarget,
  selectDailyReplayFor,
  selectDailySnapshotFor,
  useGameStore,
} from '../../src/state/gameStore';
import {
  DAILY_REPLAYS_KEPT,
  migrateGame,
  pruneDailyReplays,
  sanitizeDailySnapshot,
} from '../../src/state/migrations';
import type { ReplayAction } from '../../shared/fold';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const TODAY = '2026-12-04';
const level: GameSnapshot = {
  level: 7,
  extraPunches: 1,
  attemptExtraPunches: 0,
  log: [['p', 1, 1]],
};

beforeEach(() => {
  act(() =>
    useGameStore.setState({ snapshot: null, daily: null, lastPlayed: 'level', dailyReplays: {} }),
  );
});

describe('game v1 → v2 migration', () => {
  test('is version 2', () => {
    expect(GAME_VERSION).toBe(2);
  });

  test('a v1 save keeps its level, has no daily, resumes the level and has no replays', () => {
    const v1 = { snapshot: { level: 12, extraPunches: 2, attemptExtraPunches: 1, log: [['h']] } };
    expect(migrateGame(v1, 1)).toEqual({
      snapshot: v1.snapshot,
      daily: null,
      lastPlayed: 'level',
      dailyReplays: {},
    });
  });

  test('a v2 save keeps the daily and the numbered level side by side', () => {
    const v2 = {
      snapshot: level,
      daily: { dateKey: TODAY, log: [['f', 0, 2, 1], ['h'], ['u']] },
      lastPlayed: 'daily',
      dailyReplays: { '2026-12-03': [['f', 1, 1, 0], ['h'], ['p', 0, 0]] },
    };
    expect(migrateGame(v2, 2)).toEqual(v2);
  });

  test('a malformed daily, last-played value or replay is dropped field by field', () => {
    const out = migrateGame(
      {
        snapshot: level,
        daily: { dateKey: '2026-13-40', log: [] },
        lastPlayed: 'shop',
        dailyReplays: {
          nope: [['h']],
          '2026-12-01': [['z']],
          '2026-12-02': [],
          '2026-12-03': [['p', 1, 2]],
        },
      },
      2,
    );
    expect(out).toEqual({
      snapshot: level,
      daily: null,
      lastPlayed: 'level',
      dailyReplays: { '2026-12-03': [['p', 1, 2]] },
    });
  });

  test('daily snapshots need a date key and a well-formed log', () => {
    expect(sanitizeDailySnapshot({ dateKey: TODAY, log: [] })).toEqual({ dateKey: TODAY, log: [] });
    expect(sanitizeDailySnapshot({ dateKey: TODAY, log: [['p', 1]] })).toBeNull();
    expect(sanitizeDailySnapshot({ log: [] })).toBeNull();
    expect(sanitizeDailySnapshot(null)).toBeNull();
  });

  test('replays keep only the newest dates', () => {
    const replays: Record<string, ReplayAction[]> = {};
    for (let d = 1; d <= 10; d++) replays[`2026-11-${String(d).padStart(2, '0')}`] = [['h']];
    const kept = Object.keys(pruneDailyReplays(replays));
    expect(kept).toHaveLength(DAILY_REPLAYS_KEPT);
    expect(kept[0]).toBe('2026-11-04');
    expect(kept.at(-1)).toBe('2026-11-10');
  });
});

describe('resume target', () => {
  const daily = { dateKey: TODAY, log: [] };

  test('today’s daily when it was played last, else the level in progress', () => {
    expect(resumeTarget({ snapshot: level, daily, lastPlayed: 'daily' }, TODAY)).toBe('daily');
    expect(resumeTarget({ snapshot: level, daily, lastPlayed: 'level' }, TODAY)).toBe('level');
    expect(resumeTarget({ snapshot: null, daily, lastPlayed: 'level' }, TODAY)).toBe('daily');
    expect(resumeTarget({ snapshot: null, daily: null, lastPlayed: 'daily' }, TODAY)).toBeNull();
  });

  test('a daily from an earlier date is never resumed', () => {
    const old = { dateKey: '2026-12-03', log: [] };
    expect(resumeTarget({ snapshot: null, daily: old, lastPlayed: 'daily' }, TODAY)).toBeNull();
    expect(resumeTarget({ snapshot: level, daily: old, lastPlayed: 'daily' }, TODAY)).toBe('level');
  });
});

describe('game store', () => {
  test('saving the daily never touches the numbered level', () => {
    const store = useGameStore.getState();
    act(() => store.saveSnapshot(level));
    act(() => store.saveDailySnapshot({ dateKey: TODAY, log: [['h']] }));
    let s = useGameStore.getState();
    expect(s.snapshot).toEqual(level);
    expect(s.lastPlayed).toBe('daily');
    expect(selectDailySnapshotFor(TODAY)(s)).toEqual({ dateKey: TODAY, log: [['h']] });
    expect(selectDailySnapshotFor('2026-12-05')(s)).toBeNull();

    act(() => s.clearDailySnapshot());
    s = useGameStore.getState();
    expect(s.daily).toBeNull();
    expect(s.snapshot).toEqual(level);

    act(() => s.saveSnapshot(level));
    expect(useGameStore.getState().lastPlayed).toBe('level');
  });

  test('the scored replay is kept per date, hints included', () => {
    const log: ReplayAction[] = [['f', 0, 1, 0], ['h'], ['p', 0, 0]];
    act(() => useGameStore.getState().recordDailyReplay(TODAY, log));
    const stored = selectDailyReplayFor(TODAY)(useGameStore.getState());
    expect(stored).toEqual(log);
    expect(stored).not.toBe(log);
    expect(selectDailyReplayFor('2026-12-03')(useGameStore.getState())).toBeUndefined();
  });
});
