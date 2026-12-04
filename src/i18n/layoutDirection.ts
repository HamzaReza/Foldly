/**
 * Keeps React Native's layout direction in step with the app language (spec §18: Arabic UI chrome
 * mirrors; the board and minimap stay left-to-right on their own).
 *
 * Android fixes the direction when the React instance starts (`I18nManager.isRTL` is a constant),
 * so a change is stored natively with `allowRTL`/`forceRTL` and applied by reloading the JS
 * bundle with `reloadAppAsync` from `expo`, which works in release builds too. Both calls are
 * always set to the wanted value: `allowRTL(false)` keeps an English (or any LTR) UI
 * left-to-right on a phone whose system language is Arabic, and `forceRTL(true)` mirrors an
 * Arabic UI on a phone set to another language.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { reloadAppAsync } from 'expo';
import { I18nManager } from 'react-native';

import { logger } from '@/utils/logger';

import { isRTLLanguage } from './direction';

/** Set just before a direction reload; cleared once a start finds the direction right. */
export const DIRECTION_RELOAD_KEY = 'foldly.directionReload';

/** Whether choosing `lng` would restart the app to flip the layout direction. */
export const needsDirectionChange = (lng: string): boolean =>
  isRTLLanguage(lng) !== I18nManager.isRTL;

/**
 * Makes the layout direction match `lng`. Resolves `true` when it has asked the app to reload
 * (render nothing more), `false` when the direction already matches or cannot be changed.
 *
 * Called at startup (a phone set to Arabic, a stored Arabic choice) and whenever the language
 * setting changes. If a reload already happened for this direction and it still did not stick
 * (an environment without native RTL support), it gives up for this launch instead of looping.
 */
export async function syncLayoutDirection(lng: string): Promise<boolean> {
  const wantRTL = isRTLLanguage(lng);
  let lastAttempt: string | null = null;
  try {
    lastAttempt = await AsyncStorage.getItem(DIRECTION_RELOAD_KEY);
  } catch (error) {
    logger.warn('Could not read the direction reload flag', error);
  }

  if (I18nManager.isRTL === wantRTL) {
    if (lastAttempt !== null) await AsyncStorage.removeItem(DIRECTION_RELOAD_KEY).catch(() => {});
    return false;
  }

  I18nManager.allowRTL(wantRTL);
  I18nManager.forceRTL(wantRTL);

  if (lastAttempt === String(wantRTL)) {
    logger.warn(`Layout direction did not change to ${wantRTL ? 'RTL' : 'LTR'} after a reload`);
    await AsyncStorage.removeItem(DIRECTION_RELOAD_KEY).catch(() => {});
    return false;
  }

  try {
    // AsyncStorage runs writes in order, so awaiting this one also lands the settings store's
    // write of the new language (issued earlier, not awaited) before the bundle reloads.
    await AsyncStorage.setItem(DIRECTION_RELOAD_KEY, String(wantRTL));
    await reloadAppAsync(`Layout direction changed to ${wantRTL ? 'RTL' : 'LTR'}`);
    return true;
  } catch (error) {
    logger.error('Could not reload to change the layout direction', error);
    return false;
  }
}
