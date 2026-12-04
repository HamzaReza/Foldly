/**
 * The in-progress games (spec §11): the numbered level (level number, Extra Punches used, action
 * log) and, separately, the daily puzzle (date key, action log), written through a debounced
 * storage after every committed action and flushed when the app goes to the background, so a
 * killed app resumes exactly where it was. Also keeps the scored daily replays (spec §7.8) for the
 * Phase 3 leaderboard submission and the share text.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { SNAPSHOT_DEBOUNCE_MS, STORAGE_KEYS } from '@/config/constants';
import type { GameSnapshot } from '@/game/controller';
import type { ReplayAction } from '@shared/fold';

import { createDebouncedStorage } from './debouncedStorage';
import {
  migrateGame,
  pruneDailyReplays,
  type DailySnapshot,
  type GamePersisted,
} from './migrations';
import { createPersistStorage } from './storage';

export type { DailySnapshot, LastPlayed } from './migrations';

export const GAME_VERSION = 2;

export interface GameStore extends GamePersisted {
  /** The numbered level in progress (also marks it as the game a cold start resumes). */
  saveSnapshot: (snapshot: GameSnapshot) => void;
  /** Drops the numbered level in progress (won, or Settings → Reset progress). */
  clearSnapshot: () => void;
  /** The daily puzzle in progress (also marks it as the game a cold start resumes). */
  saveDailySnapshot: (snapshot: DailySnapshot) => void;
  clearDailySnapshot: () => void;
  /** Keeps the scored attempt's replay for `dateKey` (written to storage right away). */
  recordDailyReplay: (dateKey: string, actions: readonly ReplayAction[]) => void;
}

export const snapshotStorage = createDebouncedStorage(AsyncStorage, SNAPSHOT_DEBOUNCE_MS);

export const useGameStore = create<GameStore>()(
  persist<GameStore, [], [], GamePersisted>(
    (set) => ({
      snapshot: null,
      daily: null,
      lastPlayed: 'level',
      dailyReplays: {},
      saveSnapshot: (snapshot) => set({ snapshot, lastPlayed: 'level' }),
      clearSnapshot: () => set({ snapshot: null }),
      saveDailySnapshot: (daily) => set({ daily, lastPlayed: 'daily' }),
      clearDailySnapshot: () => set({ daily: null }),
      recordDailyReplay: (dateKey, actions) => {
        set((s) => ({
          dailyReplays: pruneDailyReplays({ ...s.dailyReplays, [dateKey]: [...actions] }),
        }));
        // The win is already in the progress store; don't leave its replay in the debounce window.
        void snapshotStorage.flush();
      },
    }),
    {
      name: STORAGE_KEYS.game,
      version: GAME_VERSION,
      storage: createPersistStorage<GamePersisted>(snapshotStorage),
      partialize: (state) => ({
        snapshot: state.snapshot,
        daily: state.daily,
        lastPlayed: state.lastPlayed,
        dailyReplays: state.dailyReplays,
      }),
      migrate: (persisted, version) => migrateGame(persisted, version),
      merge: (persisted, current) =>
        persisted === undefined ? current : { ...current, ...migrateGame(persisted, GAME_VERSION) },
    },
  ),
);

export const selectDailySnapshot = (s: GameStore): DailySnapshot | null => s.daily;

/** The daily in progress for `dateKey`, or null (a daily from another date is not resumed). */
export const selectDailySnapshotFor =
  (dateKey: string) =>
  (s: GameStore): DailySnapshot | null =>
    s.daily !== null && s.daily.dateKey === dateKey ? s.daily : null;

/** The scored replay of a date (stored reference), or undefined. */
export const selectDailyReplayFor =
  (dateKey: string) =>
  (s: GameStore): readonly ReplayAction[] | undefined =>
    s.dailyReplays[dateKey];

export type ResumeTarget = 'level' | 'daily' | null;

/**
 * What a cold start resumes on `today`: today's daily when it was played last and is still in
 * progress, otherwise the numbered level in progress, otherwise nothing. A daily from an earlier
 * date is never resumed (its puzzle is gone from the Daily screen).
 */
export function resumeTarget(
  state: Pick<GamePersisted, 'snapshot' | 'daily' | 'lastPlayed'>,
  today: string,
): ResumeTarget {
  const dailyOpen = state.daily !== null && state.daily.dateKey === today;
  if (dailyOpen && (state.lastPlayed === 'daily' || state.snapshot === null)) return 'daily';
  return state.snapshot !== null ? 'level' : null;
}

/** `resumeTarget` as a selector (a primitive). Pass `useToday()`. */
export const selectResumeTargetFor =
  (today: string) =>
  (s: GameStore): ResumeTarget =>
    resumeTarget(s, today);

/** Writes the pending snapshot whenever the app leaves the foreground. Returns the unsubscribe. */
export function flushSnapshotOnBackground(): () => void {
  const subscription = AppState.addEventListener('change', (state) => {
    if (state !== 'active') void snapshotStorage.flush();
  });
  return () => subscription.remove();
}
