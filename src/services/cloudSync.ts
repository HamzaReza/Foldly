/**
 * Cloud save sync (spec §20.3): pull and merge on sign-in, then push after progress changes (at
 * most once per `CLOUD_PUSH_INTERVAL_MS`) and whenever the app goes to the background. Failures
 * only set `syncState: 'error'` and retry later; play never waits for the network.
 *
 * One sync is one Firestore transaction: read `users/{uid}`, merge this device's progress into it
 * (`mergeProgress`), write the full document. The merge is applied to the progress store after
 * the commit, re-merged with anything the player did meanwhile. A document written by a newer
 * client (`saveVersion` above ours) is never merged into or overwritten.
 *
 * Balance baselines (the account balances this device's balances already include) are kept per
 * uid in AsyncStorage, so the next merge adds only this device's change since then.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { AppState, type AppStateStatus } from 'react-native';

import { CLOUD_PUSH_INTERVAL_MS, CLOUD_PUSH_MIN_DELAY_MS, STORAGE_KEYS } from '@/config/constants';
import { useAccountStore } from '@/state/accountStore';
import { pickProgress, useProgressStore } from '@/state/progressStore';
import { logger } from '@/utils/logger';

import {
  balancesOf,
  fromCloudSave,
  mergeProgress,
  sameCloudProgress,
  toCloudSave,
  toSynced,
  type Balances,
  type SyncedProgress,
} from './cloudSave';
import { getFirebase } from './firebase';

/** Longest wait between retries after failed syncs. */
const MAX_RETRY_MS = 5 * 60_000;

export class NewerCloudSaveError extends Error {
  constructor(readonly saveVersion: number) {
    super(`Cloud save version ${saveVersion} is newer than this app`);
    this.name = 'NewerCloudSaveError';
  }
}

// ---------------------------------------------------------------------------------------------
// Baselines

type BaselineMap = Record<string, Balances>;

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** Stored baselines, keeping only well-formed entries. Pure. */
export function parseBaselines(raw: string | null): BaselineMap {
  if (raw === null) return {};
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return {};
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return {};
  const out: BaselineMap = {};
  for (const [uid, value] of Object.entries(data as Record<string, unknown>)) {
    if (typeof value !== 'object' || value === null) continue;
    const b = value as Record<string, unknown>;
    if (isCount(b.coins) && isCount(b.hints) && isCount(b.extraPunches)) {
      out[uid] = { coins: b.coins, hints: b.hints, extraPunches: b.extraPunches };
    }
  }
  return out;
}

let baselines: BaselineMap | null = null;

async function loadBaselines(): Promise<BaselineMap> {
  if (baselines !== null) return baselines;
  try {
    baselines = parseBaselines(await AsyncStorage.getItem(STORAGE_KEYS.syncBaselines));
  } catch (error: unknown) {
    logger.warn('Sync baselines unreadable', error);
    baselines = {};
  }
  return baselines;
}

async function storeBaselines(map: BaselineMap): Promise<void> {
  baselines = map;
  try {
    await AsyncStorage.setItem(STORAGE_KEYS.syncBaselines, JSON.stringify(map));
  } catch (error: unknown) {
    logger.warn('Sync baselines not saved', error);
  }
}

/** Drops an account's baseline (its cloud save was deleted). */
export async function forgetBaseline(uid: string): Promise<void> {
  const { [uid]: _dropped, ...rest } = await loadBaselines();
  await storeBaselines(rest);
}

// ---------------------------------------------------------------------------------------------
// Sync

interface SyncRuntime {
  dirty: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  inFlight: Promise<boolean> | null;
  lastAttemptAt: number;
  failures: number;
  /** Set while the progress store is updated from a merge (that change is not a local edit). */
  applying: boolean;
  /** No sync for this account (its save is newer than this app, or it is being deleted). */
  blockedUid: string | null;
  suspended: boolean;
}

const rt: SyncRuntime = {
  dirty: false,
  timer: null,
  inFlight: null,
  lastAttemptAt: 0,
  failures: 0,
  applying: false,
  blockedUid: null,
  suspended: false,
};

const currentUid = (): string | null => getFirebase()?.auth.currentUser?.uid ?? null;

function canSync(): boolean {
  const uid = currentUid();
  return uid !== null && !rt.suspended && rt.blockedUid !== uid;
}

function clearTimer(): void {
  if (rt.timer !== null) clearTimeout(rt.timer);
  rt.timer = null;
}

/** Plans the next push: never sooner than the push interval after the last attempt. */
function schedule(): void {
  if (!canSync() || rt.timer !== null) return;
  const backoff =
    rt.failures === 0
      ? CLOUD_PUSH_INTERVAL_MS
      : Math.min(MAX_RETRY_MS, CLOUD_PUSH_INTERVAL_MS * 2 ** (rt.failures - 1));
  const delay = Math.max(CLOUD_PUSH_MIN_DELAY_MS, rt.lastAttemptAt + backoff - Date.now());
  rt.timer = setTimeout(() => {
    rt.timer = null;
    void syncNow();
  }, delay);
}

async function runSync(): Promise<boolean> {
  const fb = getFirebase();
  const user = fb?.auth.currentUser ?? null;
  if (fb === null || user === null || !canSync()) return false;
  // Progress still loading from storage (hydration timed out): merging defaults would be wrong.
  if (!useProgressStore.persist.hasHydrated()) {
    rt.dirty = true;
    return false;
  }
  const uid = user.uid;
  const email = user.emailVerified ? user.email : null;
  rt.dirty = false;
  rt.lastAttemptAt = Date.now();
  useAccountStore.setState({ syncState: 'syncing' });
  try {
    const map = await loadBaselines();
    const baseline = map[uid] ?? null;
    const ref = doc(fb.db, 'users', uid);
    const { merged, before } = await runTransaction(fb.db, async (tx) => {
      const snap = await tx.get(ref);
      const local = pickProgress(useProgressStore.getState());
      let next = local;
      if (snap.exists()) {
        const parsed = fromCloudSave(snap.data(), Date.now());
        if (parsed.kind === 'newer') throw new NewerCloudSaveError(parsed.saveVersion);
        if (parsed.kind === 'ok') next = mergeProgress(local, parsed.progress, baseline);
        else logger.warn('Unreadable cloud save replaced', uid);
      }
      tx.set(ref, { ...toCloudSave(next, email), updatedAt: serverTimestamp() });
      return { merged: next, before: local };
    });
    // The account switched while the write was in flight: keep this device's state as it is.
    if (currentUid() !== uid) return false;
    const current = pickProgress(useProgressStore.getState());
    // Re-merge so anything played during the write stays: merged + (current - before).
    const final = mergeProgress(current, merged, balancesOf(before));
    if (!sameCloudProgress(final, current)) {
      rt.applying = true;
      try {
        useProgressStore.setState(toSynced(final));
      } finally {
        rt.applying = false;
      }
    }
    await storeBaselines({ ...(await loadBaselines()), [uid]: balancesOf(merged) });
    if (!sameCloudProgress(final, merged)) rt.dirty = true;
    rt.failures = 0;
    useAccountStore.setState({ syncState: 'idle', lastSyncAt: Date.now() });
    return true;
  } catch (error: unknown) {
    if (error instanceof NewerCloudSaveError) rt.blockedUid = uid;
    else rt.dirty = true;
    rt.failures += 1;
    logger.warn('Cloud sync failed', error);
    if (currentUid() === uid) useAccountStore.setState({ syncState: 'error' });
    return false;
  }
}

/**
 * Pulls, merges and pushes now (coalesced with a sync already running). Resolves true when the
 * cloud save and this device agree; never rejects.
 */
export function syncNow(): Promise<boolean> {
  if (rt.inFlight !== null) return rt.inFlight;
  clearTimer();
  rt.inFlight = runSync().finally(() => {
    rt.inFlight = null;
    if (rt.dirty) schedule();
  });
  return rt.inFlight;
}

/** Stops syncing (account deletion in progress) once the running sync, if any, has finished. */
export async function suspendCloudSync(): Promise<void> {
  rt.suspended = true;
  clearTimer();
  if (rt.inFlight !== null) await rt.inFlight;
}

export function resumeCloudSync(): void {
  rt.suspended = false;
  if (rt.dirty) schedule();
}

const SYNCED_KEYS: readonly (keyof SyncedProgress)[] = [
  'installDate',
  'level',
  'stars',
  'album',
  'albumRewards',
  'coins',
  'hints',
  'extraPunches',
  'streak',
  'bestStreak',
  'lastDailyDate',
  'dailyHistory',
  'giftDayIndex',
  'lastGiftDate',
  'ownedSkins',
  'activeSkin',
  'ownedShapes',
  'activeShape',
  'tutorialDone',
  'processedTransactions',
];

/** A store change touched the cloud save (references change only when a value changes). */
export const syncedChanged = (next: SyncedProgress, prev: SyncedProgress): boolean =>
  SYNCED_KEYS.some((key) => next[key] !== prev[key]);

/**
 * Wires the sync to the stores and the app lifecycle (once per JS context). Returns the
 * unsubscribe for tests.
 */
export function startCloudSync(): () => void {
  const offProgress = useProgressStore.subscribe((next, prev) => {
    if (rt.applying || !syncedChanged(next, prev)) return;
    rt.dirty = true;
    schedule();
  });
  let lastUid: string | null = useAccountStore.getState().user?.uid ?? null;
  const offAccount = useAccountStore.subscribe((state) => {
    const uid = state.user?.uid ?? null;
    if (uid === lastUid) return;
    lastUid = uid;
    clearTimer();
    rt.failures = 0;
    rt.lastAttemptAt = 0;
    // Pull and merge right after sign-in (also when Firebase restores a session at launch).
    if (uid !== null) void syncNow();
  });
  const appState = AppState.addEventListener('change', (status: AppStateStatus) => {
    if (!canSync()) return;
    if (status === 'background' && rt.dirty) void syncNow();
    else if (
      status === 'active' &&
      (rt.dirty || useAccountStore.getState().syncState === 'error')
    ) {
      rt.dirty = true;
      schedule();
    }
  });
  return () => {
    offProgress();
    offAccount();
    appState.remove();
    clearTimer();
  };
}

/** Test hook: forgets the runtime state and the cached baselines. */
export function resetCloudSyncForTests(): void {
  clearTimer();
  Object.assign(rt, {
    dirty: false,
    inFlight: null,
    lastAttemptAt: 0,
    failures: 0,
    applying: false,
    blockedUid: null,
    suspended: false,
  });
  baselines = null;
}
