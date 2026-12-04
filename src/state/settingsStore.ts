import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { STORAGE_KEYS } from '@/config/constants';

import { migrateSettings } from './migrations';
import {
  DEFAULT_SETTINGS,
  SETTINGS_VERSION,
  type LanguagePreference,
  type QualitySetting,
  type ReducedMotionSetting,
  type SettingsState,
} from './settingsModel';
import { createPersistStorage } from './storage';

export interface SettingsActions {
  setSound: (sound: boolean) => void;
  setVibration: (vibration: boolean) => void;
  setHighContrast: (highContrast: boolean) => void;
  setReducedMotion: (reducedMotion: ReducedMotionSetting) => void;
  /** An explicit choice; also clears the automatic downgrade so `auto` measures afresh. */
  setQuality: (quality: QualitySetting) => void;
  /** Called by the frame-time monitor; ignored unless `quality` is `auto`. */
  markAutoQualityDowngraded: () => void;
  setLanguage: (language: LanguagePreference) => void;
}

export type SettingsStore = SettingsState & SettingsActions;

const pickSettings = (state: SettingsState): SettingsState => ({
  sound: state.sound,
  vibration: state.vibration,
  highContrast: state.highContrast,
  reducedMotion: state.reducedMotion,
  quality: state.quality,
  autoQualityDowngraded: state.autoQualityDowngraded,
  language: state.language,
});

export const useSettingsStore = create<SettingsStore>()(
  persist<SettingsStore, [], [], SettingsState>(
    (set, get) => ({
      ...DEFAULT_SETTINGS,
      setSound: (sound) => set({ sound }),
      setVibration: (vibration) => set({ vibration }),
      setHighContrast: (highContrast) => set({ highContrast }),
      setReducedMotion: (reducedMotion) => set({ reducedMotion }),
      setQuality: (quality) => set({ quality, autoQualityDowngraded: false }),
      markAutoQualityDowngraded: () => {
        if (get().quality === 'auto') set({ autoQualityDowngraded: true });
      },
      setLanguage: (language) => set({ language }),
    }),
    {
      name: STORAGE_KEYS.settings,
      version: SETTINGS_VERSION,
      storage: createPersistStorage<SettingsState>(),
      partialize: pickSettings,
      migrate: (persisted, version) => migrateSettings(persisted, version),
      merge: (persisted, current) =>
        persisted === undefined
          ? current
          : { ...current, ...migrateSettings(persisted, SETTINGS_VERSION) },
    },
  ),
);

/** Narrow selectors: each returns one stored value, so a component re-renders only for it. */
export const selectSound = (s: SettingsStore): boolean => s.sound;
export const selectVibration = (s: SettingsStore): boolean => s.vibration;
export const selectHighContrast = (s: SettingsStore): boolean => s.highContrast;
export const selectReducedMotion = (s: SettingsStore): ReducedMotionSetting => s.reducedMotion;
export const selectQuality = (s: SettingsStore): QualitySetting => s.quality;
export const selectAutoQualityDowngraded = (s: SettingsStore): boolean => s.autoQualityDowngraded;
export const selectLanguage = (s: SettingsStore): LanguagePreference => s.language;
