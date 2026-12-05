export type ReducedMotionSetting = 'system' | 'on' | 'off';
export type QualitySetting = 'auto' | 'high' | 'low';
/** `'system'` follows the device language; anything else is a language tag. */
export type LanguagePreference = 'system' | string;
/**
 * The notification soft prompt (spec §16): `none` until it is first shown after the level-3 win,
 * `dismissed` after "Not now" (asked once more after level 15), `done` after "Allow" or the second
 * showing.
 */
export type NotificationPromptStage = 'none' | 'dismissed' | 'done';

/**
 * Spec §19 settings. Colour-blind shape cues (back hatch, X on wrong holes, outlined targets) are
 * always on; `highContrast` adds stronger edges, creases and hatching on top.
 */
export interface SettingsState {
  sound: boolean;
  vibration: boolean;
  highContrast: boolean;
  reducedMotion: ReducedMotionSetting;
  quality: QualitySetting;
  /**
   * Set by the frame-time monitor when `quality` is `auto` and the phone could not hold the frame
   * budget; remembered across launches. Choosing any quality clears it.
   */
  autoQualityDowngraded: boolean;
  language: LanguagePreference;
  /** Local reminders (spec §16); they also need the Android permission. */
  notifications: boolean;
  notificationPrompt: NotificationPromptStage;
}

export const SETTINGS_VERSION = 3;

export const DEFAULT_SETTINGS: SettingsState = {
  sound: true,
  vibration: true,
  highContrast: false,
  reducedMotion: 'system',
  quality: 'auto',
  autoQualityDowngraded: false,
  language: 'system',
  notifications: true,
  notificationPrompt: 'none',
};

export type EffectiveQuality = 'high' | 'low';

/** An explicit choice wins; `auto` follows the frame monitor. */
export const effectiveQuality = (
  quality: QualitySetting,
  autoQualityDowngraded: boolean,
): EffectiveQuality => (quality === 'auto' ? (autoQualityDowngraded ? 'low' : 'high') : quality);

/** Reduced motion: an explicit on/off wins over the system setting. */
export const effectiveReducedMotion = (setting: ReducedMotionSetting, system: boolean): boolean =>
  setting === 'system' ? system : setting === 'on';
