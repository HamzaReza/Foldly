import type { DailyBoard, LeaderboardEntry } from '../../src/services/leaderboard';
import {
  canRefreshBoard,
  deleteMessageKey,
  flagEmoji,
  formatMoment,
  LEADERBOARD_REFRESH_MS,
  leaderboardContent,
  leaderboardRows,
  ownBoardNote,
  regionName,
  showSignInCard,
  signInMessageKey,
  syncLine,
} from '../../src/ui/account/accountView';

const entry = (uid: string, actions: number, extra: Partial<LeaderboardEntry> = {}) => ({
  uid,
  displayName: `Player ${uid}`,
  region: 'US',
  actions,
  stars: 3 as const,
  createdAt: 1,
  ...extra,
});

const board = (extra: Partial<DailyBoard> = {}): DailyBoard => ({
  dateKey: '2026-12-05',
  top: [entry('a', 8), entry('b', 9), entry('c', 9)],
  me: null,
  rank: null,
  fetchedAt: 1000,
  fromCache: false,
  ...extra,
});

describe('Home sign-in card', () => {
  test('guests from level 6 until dismissed; busy while signing in', () => {
    expect(showSignInCard({ status: 'guest', level: 5, dismissed: false })).toBe(false);
    expect(showSignInCard({ status: 'guest', level: 6, dismissed: false })).toBe(true);
    expect(showSignInCard({ status: 'signingIn', level: 40, dismissed: false })).toBe(true);
    expect(showSignInCard({ status: 'guest', level: 40, dismissed: true })).toBe(false);
  });

  test('never when signed in or unavailable', () => {
    expect(showSignInCard({ status: 'signedIn', level: 40, dismissed: false })).toBe(false);
    expect(showSignInCard({ status: 'disabled', level: 40, dismissed: false })).toBe(false);
  });
});

describe('result messages', () => {
  test('every sign-in failure has its own message', () => {
    expect(signInMessageKey({ ok: true })).toBe('account.signedIn');
    const reasons = ['cancelled', 'noPlayServices', 'network', 'disabled', 'unknown'] as const;
    const keys = reasons.map((reason) => signInMessageKey({ ok: false, reason }));
    expect(keys).toEqual([
      'account.signInCancelled',
      'account.signInNoPlayServices',
      'account.signInNetwork',
      'account.unavailable',
      'account.signInFailed',
    ]);
  });

  test('every delete failure has its own message', () => {
    expect(deleteMessageKey({ ok: true })).toBe('account.deleted');
    const reasons = ['network', 'requiresRecentLogin', 'disabled', 'unknown'] as const;
    expect(reasons.map((reason) => deleteMessageKey({ ok: false, reason }))).toEqual([
      'account.deleteNetwork',
      'account.deleteRecentLogin',
      'account.unavailable',
      'account.deleteFailed',
    ]);
  });
});

test('sync line: syncing, error, last sync, never', () => {
  expect(syncLine('syncing', 5)).toEqual({ key: 'account.syncing' });
  expect(syncLine('error', 5)).toEqual({ key: 'account.syncError' });
  expect(syncLine('idle', 5)).toEqual({ key: 'account.lastSync', at: 5 });
  expect(syncLine('idle', null)).toEqual({ key: 'account.notSynced' });
});

describe('regions', () => {
  test('flag emoji from a two-letter code; nothing for a bad one', () => {
    expect(flagEmoji('US')).toBe('🇺🇸');
    expect(flagEmoji('JP')).toBe('🇯🇵');
    expect(flagEmoji(null)).toBeNull();
    expect(flagEmoji('us')).toBeNull();
    expect(flagEmoji('USA')).toBeNull();
  });

  test('region names for screen readers fall back to the code', () => {
    const name = regionName('DE', 'en');
    expect(['Germany', 'DE']).toContain(name);
  });
});

describe('leaderboard rows', () => {
  test('ranks follow the list order; the player is highlighted in the top list', () => {
    const rows = leaderboardRows(board({ me: entry('b', 9), rank: 2 }), 'b');
    expect(rows.top.map((r) => [r.rank, r.entry.uid, r.isMe])).toEqual([
      [1, 'a', false],
      [2, 'b', true],
      [3, 'c', false],
    ]);
    expect(rows.own).toBeNull();
  });

  test('outside the top list the own row carries the counted rank', () => {
    const rows = leaderboardRows(board({ me: entry('z', 30), rank: 77 }), 'z');
    expect(rows.top.some((r) => r.isMe)).toBe(false);
    expect(rows.own).toEqual({ rank: 77, entry: entry('z', 30), isMe: true });
  });

  test('a guest or a missing rank gets no own row', () => {
    expect(leaderboardRows(board(), null).own).toBeNull();
    expect(leaderboardRows(board({ me: entry('z', 30), rank: null }), 'z').own).toBeNull();
  });
});

describe('leaderboard content', () => {
  test('hidden, loading and error only without a board', () => {
    expect(leaderboardContent({ status: 'disabled', board: null })).toEqual({ kind: 'hidden' });
    expect(leaderboardContent({ status: 'loading', board: null })).toEqual({ kind: 'loading' });
    expect(leaderboardContent({ status: 'error', board: null })).toEqual({ kind: 'error' });
  });

  test('a cached board or a failed refresh is stale; an empty board says so', () => {
    expect(leaderboardContent({ status: 'ready', board: board() })).toMatchObject({
      kind: 'board',
      empty: false,
      stale: false,
    });
    expect(
      leaderboardContent({ status: 'ready', board: board({ fromCache: true }) }),
    ).toMatchObject({ stale: true });
    expect(leaderboardContent({ status: 'error', board: board() })).toMatchObject({ stale: true });
    expect(leaderboardContent({ status: 'loading', board: board({ top: [] }) })).toMatchObject({
      kind: 'board',
      empty: true,
    });
  });
});

test('own-board note: pending after a scored daily, join before; none for guests or when off', () => {
  const base = {
    status: 'signedIn' as const,
    onBoard: false,
    scoredToday: true,
    submissions: true,
  };
  expect(ownBoardNote(base)).toBe('daily.boardPending');
  expect(ownBoardNote({ ...base, scoredToday: false })).toBe('daily.boardJoin');
  expect(ownBoardNote({ ...base, onBoard: true })).toBeNull();
  expect(ownBoardNote({ ...base, status: 'guest' })).toBeNull();
  expect(ownBoardNote({ ...base, submissions: false })).toBeNull();
});

test('pull to refresh waits 30 s after the last load', () => {
  expect(canRefreshBoard(null, 0)).toBe(true);
  expect(canRefreshBoard(1000, 1000 + LEADERBOARD_REFRESH_MS - 1)).toBe(false);
  expect(canRefreshBoard(1000, 1000 + LEADERBOARD_REFRESH_MS)).toBe(true);
});

describe('formatMoment', () => {
  const at = new Date(2026, 11, 5, 14, 5).getTime();

  test('only the time on the same day, the date too otherwise', () => {
    expect(formatMoment(at, '2026-12-05', 'en')).toMatch(/2:05/);
    expect(formatMoment(at, '2026-12-05', 'en')).not.toMatch(/Dec/);
    expect(formatMoment(at, '2026-12-06', 'en')).toMatch(/Dec 5/);
  });

  test('Latin digits in Arabic', () => {
    expect(formatMoment(at, '2026-12-05', 'ar')).toMatch(/[0-9]/);
    expect(formatMoment(at, '2026-12-05', 'ar')).not.toMatch(/[٠-٩]/);
  });
});
