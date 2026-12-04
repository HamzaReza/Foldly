import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, waitFor } from '@testing-library/react-native';

import { STORAGE_KEYS } from '../../src/config/constants';
import {
  fetchDailyBoard,
  parseCachedBoard,
  parseEntry,
  pendingSubmissions,
  resetScoreSubmissionForTests,
  submitErrorOutcome,
  submitPendingScores,
  useDailyLeaderboard,
  utcDateKey,
  type DailyBoard,
} from '../../src/services/leaderboard';
import { useAccountStore } from '../../src/state/accountStore';
import { useGameStore } from '../../src/state/gameStore';
import { createDefaultProgress } from '../../src/state/progressModel';
import { useProgressStore } from '../../src/state/progressStore';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('expo-localization', () => ({
  getLocales: () => [{ regionCode: 'DE' }],
}));

interface MockEntry {
  actions: number;
  stars: number;
  displayName: string;
  region: string | null;
  createdAt: number;
}

type MockFilter = { field: 'actions' | 'createdAt'; op: '<' | '=='; value: unknown };

const mockBoard = { entries: new Map<string, MockEntry>(), fail: false };
const mockAuth: { currentUser: { uid: string } | null } = { currentUser: null };
const mockCallable = jest.fn();

jest.mock('../../src/services/firebase', () => ({
  getFirebase: () => ({ db: {}, auth: mockAuth, functions: {} }),
}));

jest.mock('firebase/functions', () => ({
  httpsCallable: (_f: unknown, name: string) => (data: unknown) => mockCallable(name, data),
}));

/** A tiny Firestore stand-in: one entries collection, `createdAt` stored as a number. */
jest.mock('firebase/firestore', () => {
  class Timestamp {
    readonly millis: number;
    constructor(millis: number) {
      this.millis = millis;
    }
    static fromMillis(millis: number): Timestamp {
      return new Timestamp(millis);
    }
    toMillis(): number {
      return this.millis;
    }
  }
  const value = (v: unknown): number => (v instanceof Timestamp ? v.toMillis() : (v as number));
  const rows = (filters: MockFilter[]) => {
    if (mockBoard.fail) throw new Error('offline');
    return [...mockBoard.entries.entries()]
      .filter(([, e]) =>
        filters.every((f) =>
          f.op === '<' ? e[f.field] < value(f.value) : e[f.field] === value(f.value),
        ),
      )
      .sort(([, a], [, b]) => a.actions - b.actions || a.createdAt - b.createdAt);
  };
  const data = (e: MockEntry) => ({ ...e, createdAt: new Timestamp(e.createdAt) });
  return {
    Timestamp,
    collection: () => ({ kind: 'collection' }),
    doc: (_c: unknown, uid: string) => ({ uid }),
    orderBy: () => null,
    limit: (n: number) => ({ limit: n }),
    where: (field: MockFilter['field'], op: MockFilter['op'], v: unknown) => ({
      field,
      op,
      value: v,
    }),
    query: (_c: unknown, ...parts: (MockFilter | { limit: number } | null)[]) => ({
      filters: parts.filter((p): p is MockFilter => p !== null && 'field' in p),
      limit: parts.find((p): p is { limit: number } => p !== null && 'limit' in p)?.limit,
    }),
    getDocs: async (q: { filters: MockFilter[]; limit?: number }) => ({
      docs: rows(q.filters)
        .slice(0, q.limit)
        .map(([id, e]) => ({ id, data: () => data(e) })),
    }),
    getDoc: async (ref: { uid: string }) => {
      if (mockBoard.fail) throw new Error('offline');
      const e = mockBoard.entries.get(ref.uid);
      return {
        exists: () => e !== undefined,
        data: () => (e === undefined ? undefined : data(e)),
        get: (field: string) => (e === undefined ? undefined : (data(e) as never)[field]),
      };
    },
    getCountFromServer: async (q: { filters: MockFilter[] }) => ({
      data: () => ({ count: rows(q.filters).length }),
    }),
  };
});

const NOW = Date.UTC(2026, 11, 5, 10);
const TODAY = '2026-12-05';

const entry = (actions: number, createdAt: number, name = 'P'): MockEntry => ({
  actions,
  stars: 3,
  displayName: name,
  region: 'US',
  createdAt,
});

beforeEach(async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  resetScoreSubmissionForTests();
  mockCallable.mockReset();
  mockBoard.entries.clear();
  mockBoard.fail = false;
  mockAuth.currentUser = null;
  await AsyncStorage.clear();
  useProgressStore.setState(createDefaultProgress(NOW));
  useGameStore.setState({ dailyReplays: {} });
  useAccountStore.setState({ status: 'guest', user: null });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('pure helpers', () => {
  test('pendingSubmissions: scored, unverified, with a replay, inside the UTC window', () => {
    const history = {
      '2026-12-02': { verified: false },
      '2026-12-04': { verified: false },
      '2026-12-05': { verified: true },
      '2026-12-06': { verified: false },
    };
    const replays = {
      '2026-12-02': [['u']] as never,
      '2026-12-03': [['u']] as never,
      '2026-12-04': [['u']] as never,
      '2026-12-05': [['u']] as never,
      '2026-12-06': [] as never,
    };
    expect(pendingSubmissions(history, replays, NOW)).toEqual(['2026-12-04']);
    expect(utcDateKey(NOW)).toBe(TODAY);
  });

  test('parseEntry validates and fills the defaults', () => {
    expect(
      parseEntry('a', { actions: 5, stars: 2, displayName: '', region: 'usa', createdAt: 7 }),
    ).toEqual({
      uid: 'a',
      displayName: 'Player',
      region: null,
      actions: 5,
      stars: 2,
      createdAt: 7,
    });
    expect(parseEntry('a', { actions: 0, stars: 2, createdAt: 7 })).toBeNull();
    expect(parseEntry('a', { actions: 3, stars: 4, createdAt: 7 })).toBeNull();
  });

  test('submit errors: refusals settle, the rest retry', () => {
    expect(submitErrorOutcome({ code: 'functions/invalid-argument' })).toBe('rejected');
    expect(submitErrorOutcome({ code: 'functions/resource-exhausted' })).toBe('rejected');
    expect(submitErrorOutcome({ code: 'functions/unavailable' })).toBe('retry');
    expect(submitErrorOutcome(new Error('x'))).toBe('retry');
  });

  test('parseCachedBoard marks a cached board and rejects junk', () => {
    const board: DailyBoard = {
      dateKey: TODAY,
      top: [{ uid: 'a', displayName: 'A', region: null, actions: 4, stars: 3, createdAt: 1 }],
      me: null,
      rank: null,
      fetchedAt: 9,
      fromCache: false,
    };
    expect(parseCachedBoard(JSON.stringify(board))).toEqual({ ...board, fromCache: true });
    expect(parseCachedBoard('nope')).toBeNull();
    expect(parseCachedBoard(JSON.stringify({ dateKey: 'x' }))).toBeNull();
  });
});

describe('submitPendingScores', () => {
  const scoreToday = (): void => {
    useProgressStore.setState({
      dailyHistory: { [TODAY]: { actions: 6, stars: 3, verified: false } },
      lastDailyDate: TODAY,
    });
    useGameStore.setState({ dailyReplays: { [TODAY]: [['p', 1, 1], ['h']] } });
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('nothing for a guest', async () => {
    scoreToday();
    await submitPendingScores();
    expect(mockCallable).not.toHaveBeenCalled();
  });

  test('submits the stored replay with the region and marks the daily verified', async () => {
    scoreToday();
    mockAuth.currentUser = { uid: 'u1' };
    mockCallable.mockResolvedValue({ data: { status: 'accepted', actions: 6, stars: 3 } });
    await submitPendingScores();
    expect(mockCallable).toHaveBeenCalledWith('submitDailyScore', {
      dateKey: TODAY,
      actions: [['p', 1, 1], ['h']],
      region: 'DE',
    });
    expect(useProgressStore.getState().dailyHistory[TODAY]?.verified).toBe(true);
    await submitPendingScores();
    expect(mockCallable).toHaveBeenCalledTimes(1);
  });

  test('notBetter also verifies (the replay passed the check)', async () => {
    scoreToday();
    mockAuth.currentUser = { uid: 'u1' };
    mockCallable.mockResolvedValue({ data: { status: 'notBetter', actions: 4, stars: 3 } });
    await submitPendingScores();
    expect(useProgressStore.getState().dailyHistory[TODAY]?.verified).toBe(true);
  });

  test('a refused replay is not retried; a network failure is', async () => {
    scoreToday();
    mockAuth.currentUser = { uid: 'u1' };
    mockCallable.mockRejectedValueOnce({ code: 'functions/unavailable' });
    await submitPendingScores();
    expect(useProgressStore.getState().dailyHistory[TODAY]?.verified).toBe(false);
    mockCallable.mockResolvedValueOnce({ data: { status: 'accepted', actions: 6, stars: 3 } });
    await jest.advanceTimersByTimeAsync(30_000);
    expect(mockCallable).toHaveBeenCalledTimes(2);
    expect(useProgressStore.getState().dailyHistory[TODAY]?.verified).toBe(true);

    resetScoreSubmissionForTests();
    useProgressStore.setState({
      dailyHistory: { [TODAY]: { actions: 6, stars: 3, verified: false } },
    });
    mockCallable.mockReset();
    mockCallable.mockRejectedValue({ code: 'functions/invalid-argument' });
    await submitPendingScores();
    await submitPendingScores();
    expect(mockCallable).toHaveBeenCalledTimes(1);
  });
});

describe('fetchDailyBoard', () => {
  test('top list in order; own rank counts fewer actions and earlier ties', async () => {
    for (let i = 0; i < 60; i += 1) mockBoard.entries.set(`p${i}`, entry(3 + (i % 5), 100 + i));
    mockBoard.entries.set('me', entry(7, 150));
    const board = await fetchDailyBoard(TODAY, 'me');
    expect(board.top).toHaveLength(50);
    expect(board.top[0]).toMatchObject({ actions: 3, createdAt: 100 });
    // 12 entries each with 3..6 actions are fewer; 7-action entries before t=150: p4,p9,…,p49.
    expect(board.me).toMatchObject({ uid: 'me', actions: 7, createdAt: 150 });
    expect(board.rank).toBe(48 + 10 + 1);
  });

  test('own entry in the top list ranks by position', async () => {
    mockBoard.entries.set('a', entry(4, 1));
    mockBoard.entries.set('me', entry(5, 2));
    const board = await fetchDailyBoard(TODAY, 'me');
    expect([board.rank, board.me?.uid]).toEqual([2, 'me']);
  });
});

describe('useDailyLeaderboard', () => {
  test('disabled without Firebase', async () => {
    useAccountStore.setState({ status: 'disabled' });
    const { result } = await renderHook(() => useDailyLeaderboard(TODAY));
    expect(result.current.status).toBe('disabled');
  });

  test('loads, caches, and shows the cache with an error when offline', async () => {
    mockBoard.entries.set('a', entry(4, 1));
    const { result, unmount } = await renderHook(() => useDailyLeaderboard(TODAY));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.board?.top).toHaveLength(1);
    await waitFor(async () =>
      expect(await AsyncStorage.getItem(STORAGE_KEYS.leaderboardCache)).not.toBeNull(),
    );
    await unmount();

    mockBoard.fail = true;
    const offline = await renderHook(() => useDailyLeaderboard(TODAY));
    await waitFor(() => expect(offline.result.current.status).toBe('error'));
    expect(offline.result.current.board).toMatchObject({ fromCache: true });
    expect(offline.result.current.board?.top).toHaveLength(1);
  });
});
