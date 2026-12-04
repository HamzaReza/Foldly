/**
 * The in-progress level (spec §11): level number, Extra Punches used and the action log, written
 * through a debounced storage after every committed action and flushed when the app goes to the
 * background, so a killed app resumes exactly where it was.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { SNAPSHOT_DEBOUNCE_MS, STORAGE_KEYS } from '@/config/constants';
import type { GameSnapshot } from '@/game/controller';

import { createDebouncedStorage } from './debouncedStorage';
import { migrateGame, type GamePersisted } from './migrations';
import { createPersistStorage } from './storage';

export const GAME_VERSION = 1;

export interface GameStore extends GamePersisted {
  saveSnapshot: (snapshot: GameSnapshot) => void;
  clearSnapshot: () => void;
}

export const snapshotStorage = createDebouncedStorage(AsyncStorage, SNAPSHOT_DEBOUNCE_MS);

export const useGameStore = create<GameStore>()(
  persist<GameStore, [], [], GamePersisted>(
    (set) => ({
      snapshot: null,
      saveSnapshot: (snapshot) => set({ snapshot }),
      clearSnapshot: () => set({ snapshot: null }),
    }),
    {
      name: STORAGE_KEYS.game,
      version: GAME_VERSION,
      storage: createPersistStorage<GamePersisted>(snapshotStorage),
      partialize: (state) => ({ snapshot: state.snapshot }),
      migrate: (persisted, version) => migrateGame(persisted, version),
      merge: (persisted, current) =>
        persisted === undefined ? current : { ...current, ...migrateGame(persisted, GAME_VERSION) },
    },
  ),
);

/** Writes the pending snapshot whenever the app leaves the foreground. Returns the unsubscribe. */
export function flushSnapshotOnBackground(): () => void {
  const subscription = AppState.addEventListener('change', (state) => {
    if (state !== 'active') void snapshotStorage.flush();
  });
  return () => subscription.remove();
}
