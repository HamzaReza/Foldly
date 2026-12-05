/**
 * Local reminders (spec §16), built on expo-notifications. No remote push.
 *
 * - The permission is never asked on launch: the play screen shows a soft prompt after the level-3
 *   win (and once more after level 15 when dismissed); only its "Allow" (or turning the Settings
 *   toggle on) calls the Android 13+ system request.
 * - On every foreground, background and relevant state change (streak, daily, gift, last open,
 *   the Settings toggle, the app language) the scheduler cancels everything and schedules the plan from
 *   `notificationPlanner`, with strings localized at scheduling time, on the `reminders` channel
 *   (created or renamed first).
 * - A tap opens the Daily screen or Home; banners are not shown while a level is being played.
 *
 * `initNotifications` starts this once, from an idle callback after the first frame.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { AppState, Linking, type AppStateStatus } from 'react-native';
import { create } from 'zustand';

import { i18n } from '@/i18n';
import { useProgressStore, type ProgressStore } from '@/state/progressStore';
import { useSettingsStore } from '@/state/settingsStore';
import { colors } from '@/ui/tokens';
import { logger } from '@/utils/logger';

import { track } from './analytics';
import {
  lastDelivered,
  planNotifications,
  routeFor,
  softPromptAnswered,
  softPromptDue,
  type NotificationKind,
  type PlannedNotification,
} from './notificationPlanner';

export const NOTIFICATION_CHANNEL_ID = 'reminders';
/** Times of the last plan scheduled, so a day that already had a reminder gets no second one. */
export const NOTIFICATION_STORAGE_KEY = 'foldly.notifications';
/** State changes often come in bursts (a win writes several fields); reschedule once after them. */
export const RESCHEDULE_DEBOUNCE_MS = 400;

export type PermissionState = 'unknown' | 'granted' | 'denied' | 'undetermined';

interface NotificationRuntimeState {
  permission: PermissionState;
  /** Android will still show its permission dialog. */
  canAskAgain: boolean;
}

const useNotificationRuntime = create<NotificationRuntimeState>()(() => ({
  permission: 'unknown',
  canAskAgain: true,
}));

interface Runtime {
  started: boolean;
  /** A level is on screen: foreground banners are suppressed. */
  playing: boolean;
  /** The last moment the app was seen open (the comeback series starts from it). */
  lastActiveAt: number;
  timer: ReturnType<typeof setTimeout> | null;
  /** Reschedules run one after another, never interleaved. */
  queue: Promise<void>;
  stop: (() => void) | null;
}

const rt: Runtime = {
  started: false,
  playing: false,
  lastActiveAt: 0,
  timer: null,
  queue: Promise.resolve(),
  stop: null,
};

/** Granted only when Android will actually show them (an app-level switch-off reads as denied). */
const permissionOf = (response: Notifications.NotificationPermissionsStatus): PermissionState => {
  const status: string = response.status;
  return status === 'granted' || status === 'denied' ? status : 'undetermined';
};

/** Re-reads the permission (Settings can change it while the app is in the background). */
export async function refreshPermission(): Promise<PermissionState> {
  try {
    const response = await Notifications.getPermissionsAsync();
    const permission = permissionOf(response);
    useNotificationRuntime.setState({ permission, canAskAgain: response.canAskAgain });
    return permission;
  } catch (error: unknown) {
    logger.warn('Notification permission unavailable', error);
    return useNotificationRuntime.getState().permission;
  }
}

/** The Android 13+ system request. Call only from an explicit player choice. */
async function requestPermission(): Promise<boolean> {
  try {
    const response = await Notifications.requestPermissionsAsync();
    const permission = permissionOf(response);
    useNotificationRuntime.setState({ permission, canAskAgain: response.canAskAgain });
    return permission === 'granted';
  } catch (error: unknown) {
    logger.warn('Notification permission request failed', error);
    return false;
  }
}

/** Creates the reminders channel, or renames it after a language change. */
async function ensureChannel(): Promise<void> {
  await Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNEL_ID, {
    name: i18n.t('notifications.channelName'),
    description: i18n.t('notifications.channelDescription'),
    importance: AndroidImportance.DEFAULT,
    lightColor: colors.accent,
  });
}

/** The localized title and body of a planned reminder. */
export function notificationContent(n: PlannedNotification): { title: string; body: string } {
  switch (n.kind) {
    case 'streak_risk':
      return {
        title: i18n.t('notifications.streakRiskTitle'),
        body: i18n.t('notifications.streakRiskBody', { count: n.streak ?? 2 }),
      };
    case 'daily_ready':
      return {
        title: i18n.t('notifications.dailyReadyTitle'),
        body: i18n.t('notifications.dailyReadyBody'),
      };
    case 'gift_ready':
      return {
        title: i18n.t('notifications.giftReadyTitle'),
        body: i18n.t('notifications.giftReadyBody'),
      };
    case 'comeback': {
      const step = Math.min(4, Math.max(1, n.step ?? 1));
      return {
        title: i18n.t(`notifications.comeback${step}Title`),
        body: i18n.t(`notifications.comeback${step}Body`),
      };
    }
  }
}

async function readPlannedTimes(): Promise<number[]> {
  try {
    const raw = await AsyncStorage.getItem(NOTIFICATION_STORAGE_KEY);
    const parsed: unknown = raw === null ? [] : JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is number => typeof v === 'number') : [];
  } catch {
    return [];
  }
}

const writePlannedTimes = (times: readonly number[]): Promise<void> =>
  AsyncStorage.setItem(NOTIFICATION_STORAGE_KEY, JSON.stringify(times));

const isEnabled = (): boolean =>
  useSettingsStore.getState().notifications &&
  useNotificationRuntime.getState().permission === 'granted';

async function runReschedule(now: number): Promise<PlannedNotification[]> {
  if (AppState.currentState === 'active') rt.lastActiveAt = now;
  const previous = await readPlannedTimes();
  await Notifications.cancelAllScheduledNotificationsAsync();
  const progress = useProgressStore.getState();
  const plan = planNotifications({
    now,
    enabled: isEnabled(),
    streak: progress.streak,
    lastDailyDate: progress.lastDailyDate,
    dailyHistory: progress.dailyHistory,
    lastGiftDate: progress.lastGiftDate,
    lastOpenAt: Math.max(progress.lastOpenAt, rt.lastActiveAt),
    lastDeliveredAt: lastDelivered(previous, now),
  });
  if (plan.length > 0) await ensureChannel();
  for (const n of plan) {
    await Notifications.scheduleNotificationAsync({
      content: {
        ...notificationContent(n),
        color: colors.accent,
        data: { kind: n.kind, url: routeFor(n.kind) },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: n.at,
        channelId: NOTIFICATION_CHANNEL_ID,
      },
    });
  }
  // Keep the times already delivered today so the day cap holds across reschedules.
  const delivered = lastDelivered(previous, now);
  await writePlannedTimes([...(delivered !== null ? [delivered] : []), ...plan.map((n) => n.at)]);
  return plan;
}

/** Cancels every reminder and schedules the plan again now. Never throws. */
export function rescheduleNow(now: number = Date.now()): Promise<PlannedNotification[]> {
  if (rt.timer !== null) {
    clearTimeout(rt.timer);
    rt.timer = null;
  }
  const run = rt.queue.then(() => runReschedule(now));
  rt.queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run.catch((error: unknown) => {
    logger.warn('Scheduling reminders failed', error);
    return [];
  });
}

/** Reschedules once a burst of state changes has settled. */
export function requestReschedule(): void {
  if (!rt.started) return;
  if (rt.timer !== null) clearTimeout(rt.timer);
  rt.timer = setTimeout(() => {
    rt.timer = null;
    void rescheduleNow();
  }, RESCHEDULE_DEBOUNCE_MS);
}

/** The play screen marks itself while a level is on screen (no foreground banners then). */
export function setPlayActive(playing: boolean): void {
  rt.playing = playing;
}

const KINDS: readonly NotificationKind[] = ['streak_risk', 'daily_ready', 'gift_ready', 'comeback'];

/** The route a tapped reminder opens (Home for anything unexpected). */
export function routeForResponse(response: Notifications.NotificationResponse): '/daily' | '/' {
  const kind = response.notification.request.content.data?.kind;
  return typeof kind === 'string' && (KINDS as readonly string[]).includes(kind)
    ? routeFor(kind as NotificationKind)
    : '/';
}

function openFromResponse(response: Notifications.NotificationResponse): void {
  const route = routeForResponse(response);
  if (route === '/daily') router.navigate('/daily');
  else router.navigate('/');
  Notifications.clearLastNotificationResponse();
}

/** The progress fields the plan reads (stores update immutably, so references tell a change). */
const progressChanged = (next: ProgressStore, prev: ProgressStore): boolean =>
  next.streak !== prev.streak ||
  next.lastDailyDate !== prev.lastDailyDate ||
  next.dailyHistory !== prev.dailyHistory ||
  next.lastGiftDate !== prev.lastGiftDate ||
  next.lastOpenAt !== prev.lastOpenAt;

async function start(): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: !rt.playing,
      shouldShowList: true,
      shouldPlaySound: !rt.playing,
      shouldSetBadge: false,
    }),
  });
  const tap = Notifications.addNotificationResponseReceivedListener(openFromResponse);
  // A tap that cold-started the app arrived before this listener.
  const launch = Notifications.getLastNotificationResponse();
  if (launch !== null) openFromResponse(launch);

  const appState = AppState.addEventListener('change', (state: AppStateStatus) => {
    if (state === 'active') {
      rt.lastActiveAt = Date.now();
      // Time zone, DST, a permission changed in Android settings: all re-read on foreground.
      void refreshPermission().then(() => rescheduleNow());
    } else if (state === 'background') {
      rt.lastActiveAt = Date.now();
      void rescheduleNow();
    }
  });
  const offProgress = useProgressStore.subscribe((next, prev) => {
    if (progressChanged(next, prev)) requestReschedule();
  });
  const offSettings = useSettingsStore.subscribe((next, prev) => {
    if (next.notifications !== prev.notifications) requestReschedule();
  });
  // Strings are localized at scheduling time: a language switch schedules them again.
  i18n.on('languageChanged', requestReschedule);
  rt.stop = () => {
    tap.remove();
    appState.remove();
    offProgress();
    offSettings();
    i18n.off('languageChanged', requestReschedule);
  };
  rt.lastActiveAt = Date.now();
  await refreshPermission();
  await rescheduleNow();
}

/** Starts reminders once (lazy, after the first frame). Never throws and never asks permission. */
export function initNotifications(): void {
  if (rt.started) return;
  rt.started = true;
  start().catch((error: unknown) => logger.error('Notifications start failed', error));
}

/** Tests only: forget the started service. */
export function resetNotificationsForTests(): void {
  rt.stop?.();
  if (rt.timer !== null) clearTimeout(rt.timer);
  rt.started = false;
  rt.playing = false;
  rt.lastActiveAt = 0;
  rt.timer = null;
  rt.queue = Promise.resolve();
  rt.stop = null;
  useNotificationRuntime.setState({ permission: 'unknown', canAskAgain: true });
}

/** Whether to show the soft prompt after winning numbered level `wonLevel`. */
export function shouldOfferSoftPrompt(wonLevel: number): boolean {
  const { permission, canAskAgain } = useNotificationRuntime.getState();
  // Until the first permission read the answer is unknown: wait for a later win.
  if (permission === 'unknown') return false;
  return softPromptDue({
    stage: useSettingsStore.getState().notificationPrompt,
    wonLevel,
    granted: permission === 'granted',
    canAskAgain,
  });
}

/** The soft prompt's answer: only "Allow" calls the system request. */
export async function answerSoftPrompt(allowed: boolean): Promise<boolean> {
  const settings = useSettingsStore.getState();
  settings.setNotificationPrompt(softPromptAnswered(settings.notificationPrompt, allowed));
  if (!allowed) {
    track('notification_prompt_result', { result: 'declined' });
    return false;
  }
  const granted = await requestPermission();
  track('notification_prompt_result', { result: granted ? 'granted' : 'denied' });
  if (granted) {
    useSettingsStore.getState().setNotifications(true);
    await rescheduleNow();
  }
  return granted;
}

export type ToggleResult = 'on' | 'off' | 'denied' | 'blocked';

/**
 * The Settings toggle. Turning it on asks Android when it still can; when Android no longer asks,
 * the preference is kept and the caller offers the app's Android settings.
 */
export async function setNotificationsEnabled(on: boolean): Promise<ToggleResult> {
  const settings = useSettingsStore.getState();
  if (!on) {
    settings.setNotifications(false);
    await rescheduleNow();
    return 'off';
  }
  settings.setNotifications(true);
  let { permission, canAskAgain } = useNotificationRuntime.getState();
  if (permission === 'unknown') {
    permission = await refreshPermission();
    canAskAgain = useNotificationRuntime.getState().canAskAgain;
  }
  if (permission !== 'granted') {
    if (!canAskAgain) return 'blocked';
    if (!(await requestPermission())) {
      return useNotificationRuntime.getState().canAskAgain ? 'denied' : 'blocked';
    }
  }
  await rescheduleNow();
  return 'on';
}

/** Opens this app's page in Android settings (notifications blocked there). */
export const openNotificationSettings = (): Promise<void> => Linking.openSettings();

export interface NotificationPermissionView {
  permission: PermissionState;
  canAskAgain: boolean;
  /** Android blocks the dialog, so only the app's Android settings can turn notifications on. */
  blocked: boolean;
}

export function useNotificationPermission(): NotificationPermissionView {
  const permission = useNotificationRuntime((s) => s.permission);
  const canAskAgain = useNotificationRuntime((s) => s.canAskAgain);
  return {
    permission,
    canAskAgain,
    blocked: permission !== 'granted' && permission !== 'unknown' && !canAskAgain,
  };
}
