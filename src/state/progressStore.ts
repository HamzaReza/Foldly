import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { STORAGE_KEYS } from '@/config/constants';

import { migrateProgress } from './migrations';
import {
  applyWin,
  createDefaultProgress,
  PROGRESS_VERSION,
  spendExtraPunch,
  spendHint,
  touchOpen,
  type ExtraPunchSpend,
  type ProgressState,
  type SpendOutcome,
  type WinInput,
  type WinOutcome,
} from './progressModel';
import { createPersistStorage } from './storage';

export interface ProgressActions {
  /** A new session started (cold launch). */
  touchOpen: (now: number) => void;
  markSeen: (now: number) => void;
  recordWin: (win: WinInput) => WinOutcome;
  /** Pays for one hint; returns null (and changes nothing) when neither stock nor coins cover it. */
  payHint: () => SpendOutcome | null;
  payExtraPunch: (usedThisLevel: number) => ExtraPunchSpend;
}

export type ProgressStore = ProgressState & ProgressActions;

const pickProgress = (s: ProgressState): ProgressState => ({
  schemaVersion: s.schemaVersion,
  installDate: s.installDate,
  lastOpenAt: s.lastOpenAt,
  lastSeenAt: s.lastSeenAt,
  sessionCount: s.sessionCount,
  level: s.level,
  stars: s.stars,
  album: s.album,
  coins: s.coins,
  hints: s.hints,
  extraPunches: s.extraPunches,
  ownedSkins: s.ownedSkins,
  activeSkin: s.activeSkin,
  ownedShapes: s.ownedShapes,
  activeShape: s.activeShape,
  tutorialDone: s.tutorialDone,
});

export const useProgressStore = create<ProgressStore>()(
  persist<ProgressStore, [], [], ProgressState>(
    (set, get) => ({
      ...createDefaultProgress(Date.now()),
      touchOpen: (now) => set(touchOpen(pickProgress(get()), now)),
      markSeen: (now) => set({ lastSeenAt: now }),
      recordWin: (win) => {
        const outcome = applyWin(pickProgress(get()), win);
        set(outcome.state);
        return outcome;
      },
      payHint: () => {
        const outcome = spendHint(pickProgress(get()));
        if (outcome !== null) set(outcome.state);
        return outcome;
      },
      payExtraPunch: (usedThisLevel) => {
        const outcome = spendExtraPunch(pickProgress(get()), usedThisLevel);
        if (typeof outcome !== 'string') set(outcome.state);
        return outcome;
      },
    }),
    {
      name: STORAGE_KEYS.progress,
      version: PROGRESS_VERSION,
      storage: createPersistStorage<ProgressState>(),
      partialize: pickProgress,
      migrate: (persisted, version) => migrateProgress(persisted, version, Date.now()),
      merge: (persisted, current) =>
        persisted === undefined
          ? current
          : { ...current, ...migrateProgress(persisted, PROGRESS_VERSION, Date.now()) },
    },
  ),
);
