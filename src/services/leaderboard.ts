/**
 * The verified daily leaderboard (spec §20.5), client side.
 *
 * Submission is automatic: a scored daily's stored replay (`useGameStore.dailyReplays`) goes to
 * `submitDailyScore` while signed in and `USE_SERVER_FUNCTIONS` is on, for dates the server still
 * accepts (UTC today ±1). Pending ones are retried after sign-in, on return to the app and with a
 * backoff after a network failure. An accepted (or already-stored, `notBetter`) replay marks the
 * daily verified on this phone (`markDailyVerified`).
 *
 * Reading: the top `LEADERBOARD_TOP` entries (fewest actions, then earliest), the player's own
 * entry and its rank from count queries. The last board read is cached in AsyncStorage and
 * shown while offline.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { LEADERBOARD_TOP, STORAGE_KEYS, USE_SERVER_FUNCTIONS } from '@/config/constants';
import { useAccountStore } from '@/state/accountStore';
import { useGameStore } from '@/state/gameStore';
import { useProgressStore } from '@/state/progressStore';
import { daysBetween, isDateKey } from '@/utils/date';
import { logger } from '@/utils/logger';
import type { ReplayAction, Stars } from '@shared/fold';

import { track } from './analytics';
import { getFirebase } from './firebase';

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  region: string | null;
  actions: number;
  stars: Stars;
  createdAt: number;
}

export interface DailyBoard {
  dateKey: string;
  top: LeaderboardEntry[];
  me: LeaderboardEntry | null;
  rank: number | null;
  fetchedAt: number;
  fromCache: boolean;
}

export interface BoardState {
  status: 'disabled' | 'loading' | 'ready' | 'error';
  board: DailyBoard | null;
  refresh: () => void;
}

const REGION = /^[A-Z]{2}$/;

// ---------------------------------------------------------------------------------------------
// Pure helpers

const toMillis = (value: unknown): number | null => {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'object' && value !== null && 'toMillis' in value) {
    const ms = (value as { toMillis: () => unknown }).toMillis();
    return typeof ms === 'number' ? ms : null;
  }
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
};

/** One stored entry, or null when malformed. Pure. */
export function parseEntry(uid: string, data: unknown): LeaderboardEntry | null {
  if (typeof data !== 'object' || data === null) return null;
  const d = data as Record<string, unknown>;
  const createdAt = toMillis(d.createdAt);
  if (typeof d.actions !== 'number' || !Number.isInteger(d.actions) || d.actions < 1) return null;
  if (d.stars !== 1 && d.stars !== 2 && d.stars !== 3) return null;
  if (createdAt === null) return null;
  return {
    uid,
    displayName:
      typeof d.displayName === 'string' && d.displayName !== '' ? d.displayName : 'Player',
    region: typeof d.region === 'string' && REGION.test(d.region) ? d.region : null,
    actions: d.actions,
    stars: d.stars,
    createdAt,
  };
}

/** The device's region (`expo-localization`), as the server accepts it, or null. */
export function deviceRegion(): string | null {
  try {
    const code = getLocales()[0]?.regionCode ?? null;
    return code !== null && REGION.test(code) ? code : null;
  } catch {
    return null;
  }
}

/** The UTC date key at `now` (the server's window is UTC today ±1). */
export const utcDateKey = (now: number): string => new Date(now).toISOString().slice(0, 10);

/**
 * Dates to submit: a scored, unverified daily with a stored replay, that the server still
 * accepts at `now`. Pure.
 */
export function pendingSubmissions(
  history: Readonly<Record<string, { verified: boolean }>>,
  replays: Readonly<Record<string, readonly ReplayAction[]>>,
  now: number,
): string[] {
  const today = utcDateKey(now);
  return Object.keys(replays)
    .filter((dateKey) => {
      const record = history[dateKey];
      if (!isDateKey(dateKey) || record === undefined || record.verified) return false;
      if ((replays[dateKey]?.length ?? 0) === 0) return false;
      return Math.abs(daysBetween(dateKey, today)) <= 1;
    })
    .sort();
}

type SubmitOutcome = 'verified' | 'rejected' | 'retry';

/** What a `submitDailyScore` error means for this date. Pure. */
export function submitErrorOutcome(error: unknown): Exclude<SubmitOutcome, 'verified'> {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  switch (code) {
    case 'functions/invalid-argument':
    case 'functions/resource-exhausted':
    case 'functions/failed-precondition':
    case 'functions/permission-denied':
    case 'functions/not-found':
      return 'rejected';
    default:
      return 'retry';
  }
}

// ---------------------------------------------------------------------------------------------
// Submission

interface SubmitResponse {
  status: 'accepted' | 'notBetter';
  actions: number;
  stars: number;
}

const MIN_RETRY_MS = 30_000;
const MAX_RETRY_MS = 10 * 60_000;

const submit = {
  /** `${uid}:${dateKey}` settled this session (verified or refused by the server). */
  settled: new Set<string>(),
  running: false,
  again: false,
  retryTimer: null as ReturnType<typeof setTimeout> | null,
  failures: 0,
};

/** Listeners told when one of the player's dailies was verified (boards then reload). */
const verifiedListeners = new Set<(dateKey: string) => void>();

function scheduleRetry(): void {
  if (submit.retryTimer !== null) return;
  const delay = Math.min(MAX_RETRY_MS, MIN_RETRY_MS * 2 ** Math.max(0, submit.failures - 1));
  submit.retryTimer = setTimeout(() => {
    submit.retryTimer = null;
    void submitPendingScores();
  }, delay);
}

/** Submits every pending daily (one at a time); never rejects. */
export async function submitPendingScores(): Promise<void> {
  if (!USE_SERVER_FUNCTIONS) return;
  if (submit.running) {
    submit.again = true;
    return;
  }
  const fb = getFirebase();
  const uid = fb?.auth.currentUser?.uid ?? null;
  if (fb === null || uid === null) return;
  submit.running = true;
  try {
    const call = httpsCallable<
      { dateKey: string; actions: ReplayAction[]; region: string | null },
      SubmitResponse
    >(fb.functions, 'submitDailyScore');
    const replays = useGameStore.getState().dailyReplays;
    const dates = pendingSubmissions(useProgressStore.getState().dailyHistory, replays, Date.now());
    for (const dateKey of dates) {
      const key = `${uid}:${dateKey}`;
      if (submit.settled.has(key)) continue;
      if (fb.auth.currentUser?.uid !== uid) break;
      try {
        const result = await call({
          dateKey,
          actions: [...replays[dateKey]!],
          region: deviceRegion(),
        });
        submit.settled.add(key);
        submit.failures = 0;
        track('leaderboard_submit', { status: result.data.status });
        if (result.data.status === 'accepted' || result.data.status === 'notBetter') {
          useProgressStore.getState().markDailyVerified(dateKey);
          for (const listener of verifiedListeners) listener(dateKey);
        }
      } catch (error: unknown) {
        logger.warn('Daily score submission failed', dateKey, error);
        if (submitErrorOutcome(error) === 'rejected') {
          submit.settled.add(key);
        } else {
          submit.failures += 1;
          scheduleRetry();
          break;
        }
      }
    }
  } finally {
    submit.running = false;
    if (submit.again) {
      submit.again = false;
      void submitPendingScores();
    }
  }
}

/** Submits after a scored daily, after sign-in and on return to the app. Returns the unsubscribe. */
export function startScoreSubmission(): () => void {
  if (!USE_SERVER_FUNCTIONS) return () => undefined;
  const run = (): void => {
    void submitPendingScores();
  };
  const offGame = useGameStore.subscribe((next, prev) => {
    if (next.dailyReplays !== prev.dailyReplays) run();
  });
  const offProgress = useProgressStore.subscribe((next, prev) => {
    if (next.dailyHistory !== prev.dailyHistory) run();
  });
  const offAccount = useAccountStore.subscribe((next, prev) => {
    if (next.user?.uid !== prev.user?.uid && next.user !== null) {
      submit.failures = 0;
      run();
    }
  });
  const appState = AppState.addEventListener('change', (status) => {
    if (status === 'active') run();
  });
  return () => {
    offGame();
    offProgress();
    offAccount();
    appState.remove();
    if (submit.retryTimer !== null) clearTimeout(submit.retryTimer);
    submit.retryTimer = null;
  };
}

/** Test hook: forgets the submission state. */
export function resetScoreSubmissionForTests(): void {
  if (submit.retryTimer !== null) clearTimeout(submit.retryTimer);
  Object.assign(submit, { running: false, again: false, retryTimer: null, failures: 0 });
  submit.settled.clear();
}

// ---------------------------------------------------------------------------------------------
// Reading

/** Reads the board of a date (top list, own entry, own rank). Rejects on a network failure. */
export async function fetchDailyBoard(dateKey: string, uid: string | null): Promise<DailyBoard> {
  const fb = getFirebase();
  if (fb === null) throw new Error('Firebase disabled');
  const entries = collection(fb.db, 'leaderboards', dateKey, 'entries');
  const topSnap = await getDocs(
    query(entries, orderBy('actions', 'asc'), orderBy('createdAt', 'asc'), limit(LEADERBOARD_TOP)),
  );
  const top: LeaderboardEntry[] = [];
  for (const d of topSnap.docs) {
    const entry = parseEntry(d.id, d.data());
    if (entry !== null) top.push(entry);
  }
  let me: LeaderboardEntry | null = null;
  let rank: number | null = null;
  if (uid !== null) {
    const index = top.findIndex((e) => e.uid === uid);
    if (index >= 0) {
      me = top[index]!;
      rank = index + 1;
    } else {
      const mine = await getDoc(doc(entries, uid));
      me = mine.exists() ? parseEntry(uid, mine.data()) : null;
      if (me !== null) {
        const createdAt = mine.get('createdAt') as unknown;
        const [fewer, tiedEarlier] = await Promise.all([
          getCountFromServer(query(entries, where('actions', '<', me.actions))),
          getCountFromServer(
            query(
              entries,
              where('actions', '==', me.actions),
              where(
                'createdAt',
                '<',
                createdAt instanceof Timestamp ? createdAt : Timestamp.fromMillis(me.createdAt),
              ),
            ),
          ),
        ]);
        rank = fewer.data().count + tiedEarlier.data().count + 1;
      }
    }
  }
  return { dateKey, top, me, rank, fetchedAt: Date.now(), fromCache: false };
}

/** A cached board, or null when malformed. Pure. */
export function parseCachedBoard(raw: string | null): DailyBoard | null {
  if (raw === null) return null;
  try {
    const data = JSON.parse(raw) as Partial<DailyBoard> | null;
    if (data === null || typeof data !== 'object' || !isDateKey(data.dateKey)) return null;
    if (!Array.isArray(data.top) || typeof data.fetchedAt !== 'number') return null;
    const top = data.top
      .map((e: unknown) =>
        typeof e === 'object' && e !== null
          ? parseEntry(String((e as LeaderboardEntry).uid), e)
          : null,
      )
      .filter((e): e is LeaderboardEntry => e !== null);
    const me =
      data.me !== null && typeof data.me === 'object'
        ? parseEntry(String(data.me.uid), data.me)
        : null;
    return {
      dateKey: data.dateKey,
      top,
      me,
      rank: typeof data.rank === 'number' && me !== null ? data.rank : null,
      fetchedAt: data.fetchedAt,
      fromCache: true,
    };
  } catch {
    return null;
  }
}

async function readCachedBoard(dateKey: string): Promise<DailyBoard | null> {
  try {
    const board = parseCachedBoard(await AsyncStorage.getItem(STORAGE_KEYS.leaderboardCache));
    return board !== null && board.dateKey === dateKey ? board : null;
  } catch {
    return null;
  }
}

async function writeCachedBoard(board: DailyBoard): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEYS.leaderboardCache, JSON.stringify(board));
  } catch (error: unknown) {
    logger.warn('Leaderboard cache not saved', error);
  }
}

interface HookState {
  /** The request (`dateKey|uid|nonce`) this status answers. */
  key: string;
  status: 'ready' | 'error';
  board: DailyBoard | null;
}

/**
 * The board of `dateKey`: the cached one first (if any), then a fresh read. It reloads on
 * `refresh()`, when the player signs in or out, and when their daily of that date is verified.
 * A failed read keeps the board shown and reports `error`.
 */
export function useDailyLeaderboard(dateKey: string): BoardState {
  const accountStatus = useAccountStore((s) => s.status);
  const uid = useAccountStore((s) => s.user?.uid ?? null);
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<HookState>({ key: '', status: 'ready', board: null });
  const disabled = accountStatus === 'disabled' || !USE_SERVER_FUNCTIONS;
  const requestKey = `${dateKey}|${uid ?? ''}|${nonce}`;

  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    const listener = (verified: string): void => {
      if (verified === dateKey) refresh();
    };
    verifiedListeners.add(listener);
    return () => {
      verifiedListeners.delete(listener);
    };
  }, [dateKey, refresh]);

  useEffect(() => {
    if (disabled) return;
    let active = true;
    const sameDate = (board: DailyBoard | null): DailyBoard | null =>
      board?.dateKey === dateKey ? board : null;
    void (async () => {
      const cached = await readCachedBoard(dateKey);
      if (active && cached !== null) {
        setState((prev) => (sameDate(prev.board) !== null ? prev : { ...prev, board: cached }));
      }
      try {
        const board = await fetchDailyBoard(dateKey, uid);
        if (!active) return;
        setState({ key: requestKey, status: 'ready', board });
        await writeCachedBoard(board);
      } catch (error: unknown) {
        logger.warn('Leaderboard read failed', error);
        if (active) {
          setState((prev) => ({ key: requestKey, status: 'error', board: sameDate(prev.board) }));
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [dateKey, uid, disabled, requestKey]);

  if (disabled) return { status: 'disabled', board: null, refresh };
  const board = state.board?.dateKey === dateKey ? state.board : null;
  return { status: state.key === requestKey ? state.status : 'loading', board, refresh };
}
