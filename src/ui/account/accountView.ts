/**
 * What the account UI shows, derived purely from the account store and the leaderboard hook
 * (spec §20.2, §20.5): which sign-in prompts appear, the message for each sign-in or delete
 * failure, the leaderboard rows and the times shown next to a sync or a cached board. No React
 * here; components derive these inside `useMemo`.
 */
import type { AccountStatus, SyncState } from '@/state/accountStore';
import type { DeleteResult, SignInResult } from '@/services/account';
import type { BoardState, DailyBoard, LeaderboardEntry } from '@/services/leaderboard';
import { localDateKey } from '@/utils/date';

/** Home's sign-in card appears for guests from level 6 (spec §20.2 "after level 5"). */
export const SIGN_IN_CARD_FROM_LEVEL = 6;

/** Pull-to-refresh on the Daily screen loads the board at most once per 30 s (spec §12.4). */
export const LEADERBOARD_REFRESH_MS = 30_000;

export interface SignInCardInputs {
  status: AccountStatus;
  level: number;
  dismissed: boolean;
}

/**
 * Home shows the sign-in card to a guest who reached level 6 and has not dismissed it. It stays
 * while a sign-in it started is running (busy), and never shows when sign-in is unavailable or
 * the player is signed in.
 */
export function showSignInCard({ status, level, dismissed }: SignInCardInputs): boolean {
  if (dismissed || level < SIGN_IN_CARD_FROM_LEVEL) return false;
  return status === 'guest' || status === 'signingIn';
}

export type SignInFailure = Extract<SignInResult, { ok: false }>['reason'];
export type DeleteFailure = Extract<DeleteResult, { ok: false }>['reason'];

export type SignInMessageKey =
  | 'account.signInCancelled'
  | 'account.signInNoPlayServices'
  | 'account.signInNetwork'
  | 'account.unavailable'
  | 'account.signInFailed';

export type DeleteMessageKey =
  | 'account.deleteNetwork'
  | 'account.deleteRecentLogin'
  | 'account.unavailable'
  | 'account.deleteFailed';

const SIGN_IN_MESSAGES: Record<SignInFailure, SignInMessageKey> = {
  cancelled: 'account.signInCancelled',
  noPlayServices: 'account.signInNoPlayServices',
  network: 'account.signInNetwork',
  disabled: 'account.unavailable',
  unknown: 'account.signInFailed',
};

const DELETE_MESSAGES: Record<DeleteFailure, DeleteMessageKey> = {
  network: 'account.deleteNetwork',
  requiresRecentLogin: 'account.deleteRecentLogin',
  disabled: 'account.unavailable',
  unknown: 'account.deleteFailed',
};

/** The toast for a sign-in result: success, or why it failed. */
export function signInMessageKey(result: SignInResult): SignInMessageKey | 'account.signedIn' {
  return result.ok ? 'account.signedIn' : SIGN_IN_MESSAGES[result.reason];
}

/** The toast for a delete result: success, or why it failed. */
export function deleteMessageKey(result: DeleteResult): DeleteMessageKey | 'account.deleted' {
  return result.ok ? 'account.deleted' : DELETE_MESSAGES[result.reason];
}

/** The line under the signed-in account: syncing, a failed sync, the last sync, or none yet. */
export type SyncLine =
  | { key: 'account.syncing' }
  | { key: 'account.syncError' }
  | { key: 'account.lastSync'; at: number }
  | { key: 'account.notSynced' };

export function syncLine(syncState: SyncState, lastSyncAt: number | null): SyncLine {
  if (syncState === 'syncing') return { key: 'account.syncing' };
  if (syncState === 'error') return { key: 'account.syncError' };
  return lastSyncAt !== null
    ? { key: 'account.lastSync', at: lastSyncAt }
    : { key: 'account.notSynced' };
}

/**
 * The flag emoji of a two-letter region code ("US" → 🇺🇸, two regional-indicator symbols), or
 * null for a missing or malformed code.
 */
export function flagEmoji(region: string | null): string | null {
  if (region === null || !/^[A-Z]{2}$/.test(region)) return null;
  const base = 0x1f1e6 - 'A'.charCodeAt(0);
  return String.fromCodePoint(base + region.charCodeAt(0), base + region.charCodeAt(1));
}

/** The region's name in `language` for screen readers, or the code when Intl has no names. */
export function regionName(region: string, language: string): string {
  try {
    const names = new Intl.DisplayNames([language], { type: 'region' });
    return names.of(region) ?? region;
  } catch {
    return region;
  }
}

export interface LeaderboardRow {
  rank: number;
  entry: LeaderboardEntry;
  isMe: boolean;
}

export interface LeaderboardRows {
  top: LeaderboardRow[];
  /** The player's own row when it is not in the top list (shown after a gap). */
  own: LeaderboardRow | null;
}

/**
 * The top list ranked 1, 2, 3 … (the board is ordered by fewest actions, then earliest; ties
 * never share a rank), with the player's own row highlighted. A player outside the top list
 * gets their own row below it, ranked by the board's count query.
 */
export function leaderboardRows(board: DailyBoard, myUid: string | null): LeaderboardRows {
  const top = board.top.map((entry, i) => ({
    rank: i + 1,
    entry,
    isMe: myUid !== null && entry.uid === myUid,
  }));
  const inTop = top.some((row) => row.isMe);
  const own =
    !inTop && board.me !== null && board.rank !== null && board.me.uid === myUid
      ? { rank: board.rank, entry: board.me, isMe: true }
      : null;
  return { top, own };
}

/** What the leaderboard card shows (the account status decides the prompts above the list). */
export type LeaderboardContent =
  | { kind: 'hidden' }
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'board'; board: DailyBoard; empty: boolean; stale: boolean };

/**
 * Hidden when the leaderboard is unavailable (no Firebase config). Loading or error only while
 * there is no board to show; otherwise the board, marked stale when it came from the offline
 * cache or the last refresh failed (then the card shows when it was last updated).
 */
export function leaderboardContent(
  state: Pick<BoardState, 'status' | 'board'>,
): LeaderboardContent {
  if (state.status === 'disabled') return { kind: 'hidden' };
  const { board } = state;
  if (board === null) return { kind: state.status === 'error' ? 'error' : 'loading' };
  return {
    kind: 'board',
    board,
    empty: board.top.length === 0,
    stale: board.fromCache || state.status === 'error',
  };
}

export interface OwnBoardNoteInputs {
  status: AccountStatus;
  /** The player's row is on the shown board (top list or own rank). */
  onBoard: boolean;
  /** Today's daily has a scored result on this phone. */
  scoredToday: boolean;
  /** `USE_SERVER_FUNCTIONS`: scores are submitted to the leaderboard at all. */
  submissions: boolean;
}

/**
 * The line for a signed-in player who is not on the board yet: their scored daily is waiting
 * for verification, or they have not solved today's puzzle. Nothing when submissions are off.
 */
export function ownBoardNote({
  status,
  onBoard,
  scoredToday,
  submissions,
}: OwnBoardNoteInputs): 'daily.boardPending' | 'daily.boardJoin' | null {
  if (status !== 'signedIn' || onBoard || !submissions) return null;
  return scoredToday ? 'daily.boardPending' : 'daily.boardJoin';
}

/** Pull-to-refresh asks for a new board only once the shown one is 30 s old. */
export function canRefreshBoard(fetchedAt: number | null, now: number): boolean {
  return fetchedAt === null || now - fetchedAt >= LEADERBOARD_REFRESH_MS;
}

/**
 * A moment shown as "14:05" on the local date `today` and "Dec 4, 14:05" otherwise, in
 * `language` with Latin digits (DECISIONS row 94).
 */
export function formatMoment(at: number, today: string, language: string): string {
  const sameDay = localDateKey(at) === today;
  const options: Intl.DateTimeFormatOptions = sameDay
    ? { hour: 'numeric', minute: '2-digit' }
    : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
  try {
    return new Intl.DateTimeFormat(`${language}-u-nu-latn`, {
      ...options,
      numberingSystem: 'latn',
    }).format(new Date(at));
  } catch {
    return new Date(at).toISOString().slice(0, 16).replace('T', ' ');
  }
}
