/**
 * Analytics (spec §21) behind one call, `track(event, params)`, with no vendor SDK. Events go to an
 * adapter: in development a logger that prints them, in release builds none, so `track` is a
 * no-op there. A vendor later plugs in with `setAnalyticsAdapter` without touching the call sites.
 * Params carry ids, counts and short reasons only, never personal data.
 */
import { logger } from '@/utils/logger';

type NoParams = Record<never, never>;

/** Every event and its params. */
export interface AnalyticsEvents {
  app_open: { session: number };
  level_start: { level: number };
  level_complete: { level: number; stars: number; actions: number };
  level_restart: { level: number };
  fold: { level: number };
  punch: { level: number };
  undo: { level: number };
  hint_used: { level: number };
  extra_punch_used: { level: number };
  level_stuck: { level: number; reason: string };
  level_skipped: { level: number };
  ad_rewarded_requested: { placement: string };
  ad_rewarded_earned: { placement: string };
  ad_interstitial_shown: NoParams;
  ad_load_failed: { format: 'rewarded' | 'interstitial' };
  shop_opened: NoParams;
  iap_started: { product: string };
  iap_success: { product: string };
  iap_failed: { product: string; reason: string };
  sign_in: NoParams;
  sign_out: NoParams;
  leaderboard_submit: { status: string };
  share_tapped: { content: 'daily' };
  notification_prompt_result: { result: 'granted' | 'denied' | 'declined' };
  daily_started: { date: string };
  daily_completed: { date: string; stars: number; actions: number; scored: boolean };
  streak_extended: { streak: number };
  skin_unlocked: { id: string; kind: 'skin' | 'shape'; source: 'coins' | 'album' };
  setting_changed: { setting: string; value: string };
  tutorial_step: { level: number; step: string };
}

export type AnalyticsEvent = keyof AnalyticsEvents;
export type AnalyticsParams = Readonly<Record<string, string | number | boolean>>;

/** Where events go (a vendor SDK, or the dev logger). */
export interface AnalyticsAdapter {
  track(event: AnalyticsEvent, params: AnalyticsParams): void;
}

/** Prints each event to the dev console. */
export const devAnalyticsAdapter: AnalyticsAdapter = {
  track: (event, params) => logger.debug(`analytics ${event}`, params),
};

const isDev = typeof __DEV__ !== 'undefined' && __DEV__;

let adapter: AnalyticsAdapter | null = isDev ? devAnalyticsAdapter : null;

/** Replaces the adapter (null turns analytics off). */
export function setAnalyticsAdapter(next: AnalyticsAdapter | null): void {
  adapter = next;
}

/** Records an event; params are required only for events that have them. Never throws. */
export function track<E extends AnalyticsEvent>(
  event: E,
  ...params: keyof AnalyticsEvents[E] extends never ? [] : [AnalyticsEvents[E]]
): void {
  if (adapter === null) return;
  try {
    adapter.track(event, (params[0] ?? {}) as AnalyticsParams);
  } catch (error: unknown) {
    logger.warn(`Analytics adapter failed on ${event}`, error);
  }
}
