/**
 * Haptic feedback (spec §17) through `expo-haptics`, all behind the in-game Vibration toggle.
 * Every call is fire-and-forget; a phone without a vibrator simply does nothing. On Android,
 * `patches/expo-haptics+58.0.8.patch` tags the vibrations as media/game usage, so the system
 * "touch feedback" switch does not silence them: only the game's toggle does.
 */
import * as Haptics from 'expo-haptics';

import { useSettingsStore } from '@/state/settingsStore';

const run = (effect: () => Promise<void>): void => {
  if (!useSettingsStore.getState().vibration) return;
  effect().catch(() => undefined);
};

/** Selection tick when a crease is selected. */
export const hapticCrease = (): void => run(() => Haptics.selectionAsync());

/** Light impact when a fold starts (on the tap). */
export const hapticFold = (): void =>
  run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));

/** Medium impact at punch contact. */
export const hapticPunch = (): void =>
  run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));

/** Success notification on a win. */
export const hapticWin = (): void =>
  run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));

/** Error notification on an invalid tap. */
export const hapticError = (): void =>
  run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
