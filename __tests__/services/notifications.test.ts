import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { AppState, Linking, type AppStateStatus } from 'react-native';

import { initI18n } from '../../src/i18n';
import {
  answerSoftPrompt,
  initNotifications,
  NOTIFICATION_CHANNEL_ID,
  NOTIFICATION_STORAGE_KEY,
  openNotificationSettings,
  rescheduleNow,
  resetNotificationsForTests,
  RESCHEDULE_DEBOUNCE_MS,
  routeForResponse,
  setNotificationsEnabled,
  setPlayActive,
  shouldOfferSoftPrompt,
} from '../../src/services/notifications';
import { createDefaultProgress } from '../../src/state/progressModel';
import { useProgressStore } from '../../src/state/progressStore';
import { DEFAULT_SETTINGS } from '../../src/state/settingsModel';
import { useSettingsStore } from '../../src/state/settingsStore';
import { localDateKey } from '../../src/utils/date';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));

jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  scheduleNotificationAsync: jest.fn(async () => 'id'),
  setNotificationHandler: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponse: jest.fn(() => null),
  clearLastNotificationResponse: jest.fn(),
}));

const mocked = jest.mocked(Notifications);

type Permission = { status: 'granted' | 'denied' | 'undetermined'; canAskAgain: boolean };
const permission = (p: Permission): Notifications.NotificationPermissionsStatus =>
  ({
    ...p,
    granted: p.status === 'granted',
    expires: 'never',
  }) as unknown as Notifications.NotificationPermissionsStatus;
const GRANTED = permission({ status: 'granted', canAskAgain: true });
const UNDETERMINED = permission({ status: 'undetermined', canAskAgain: true });
const BLOCKED = permission({ status: 'denied', canAskAgain: false });

let appStateListener: ((state: AppStateStatus) => void) | null = null;

const scheduled = () => mocked.scheduleNotificationAsync.mock.calls.map(([request]) => request);

/** Lets the service's promise chain settle (it never uses timers for it). */
const settle = async () => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

const startService = async () => {
  initNotifications();
  await settle();
};

beforeAll(async () => {
  await initI18n('en');
});

beforeEach(async () => {
  jest.useRealTimers();
  resetNotificationsForTests();
  jest.clearAllMocks();
  await AsyncStorage.clear();
  useSettingsStore.setState({ ...DEFAULT_SETTINGS });
  useProgressStore.setState(createDefaultProgress(Date.now()));
  mocked.getPermissionsAsync.mockResolvedValue(GRANTED);
  mocked.requestPermissionsAsync.mockResolvedValue(GRANTED);
  appStateListener = null;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appStateListener = listener as (state: AppStateStatus) => void;
    return { remove: jest.fn() };
  });
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
});

afterAll(() => {
  resetNotificationsForTests();
});

describe('scheduler', () => {
  test('starts without asking permission, creates the channel first, schedules localized reminders', async () => {
    await startService();
    expect(mocked.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(mocked.setNotificationHandler).toHaveBeenCalledTimes(1);
    expect(mocked.cancelAllScheduledNotificationsAsync).toHaveBeenCalled();
    expect(mocked.setNotificationChannelAsync).toHaveBeenCalledWith(
      NOTIFICATION_CHANNEL_ID,
      expect.objectContaining({ name: 'Reminders', importance: 3 }),
    );
    const requests = scheduled();
    expect(requests.length).toBeGreaterThan(0);
    const channelOrder = mocked.setNotificationChannelAsync.mock.invocationCallOrder[0] ?? 0;
    const firstSchedule = mocked.scheduleNotificationAsync.mock.invocationCallOrder[0] ?? 0;
    expect(channelOrder).toBeLessThan(firstSchedule);
    const daily = requests.find((r) => r.content.data?.kind === 'daily_ready');
    expect(daily?.content.title).toBe("Today's puzzle is ready");
    expect(daily?.content.data?.url).toBe('/daily');
    expect(daily?.trigger).toEqual(
      expect.objectContaining({ type: 'date', channelId: NOTIFICATION_CHANNEL_ID }),
    );
    // At most one per local day.
    const days = requests.map((r) => localDateKey(Number((r.trigger as { date: number }).date)));
    expect(new Set(days).size).toBe(days.length);
    // The plan is remembered for the day cap.
    expect(JSON.parse((await AsyncStorage.getItem(NOTIFICATION_STORAGE_KEY)) ?? '[]')).toHaveLength(
      requests.length,
    );
  });

  test('without the permission or with the toggle off: everything cancelled, nothing scheduled', async () => {
    mocked.getPermissionsAsync.mockResolvedValue(UNDETERMINED);
    await startService();
    expect(mocked.cancelAllScheduledNotificationsAsync).toHaveBeenCalled();
    expect(scheduled()).toHaveLength(0);

    mocked.getPermissionsAsync.mockResolvedValue(GRANTED);
    resetNotificationsForTests();
    jest.clearAllMocks();
    useSettingsStore.setState({ notifications: false });
    await startService();
    expect(scheduled()).toHaveLength(0);
  });

  test('the streak reminder uses the localized plural', async () => {
    const now = Date.now();
    const today = localDateKey(now);
    const yesterday = localDateKey(now - 86_400_000);
    useProgressStore.setState({ streak: 4, lastDailyDate: yesterday, lastGiftDate: today });
    await startService();
    const risk = scheduled().find((r) => r.content.data?.kind === 'streak_risk');
    // Today's 20:00 may have passed when the suite runs late; then tomorrow has no streak left.
    if (risk !== undefined) {
      expect(risk.content.body).toBe(
        "Your 4-day streak ends at midnight. Solve today's puzzle to keep it.",
      );
    }
    expect(scheduled().every((r) => typeof r.content.title === 'string')).toBe(true);
  });

  test('a relevant state change reschedules once, after the burst', async () => {
    await startService();
    jest.useFakeTimers();
    mocked.cancelAllScheduledNotificationsAsync.mockClear();
    mocked.scheduleNotificationAsync.mockClear();
    const today = localDateKey(Date.now());
    useProgressStore.setState({ lastGiftDate: today });
    useProgressStore.setState({
      dailyHistory: { [today]: { actions: 4, stars: 3, verified: true } },
    });
    // An unrelated change does not.
    useProgressStore.setState({ coins: 999 });
    expect(mocked.cancelAllScheduledNotificationsAsync).not.toHaveBeenCalled();
    jest.advanceTimersByTime(RESCHEDULE_DEBOUNCE_MS);
    jest.useRealTimers();
    await settle();
    expect(mocked.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
    expect(
      scheduled().every(
        (r) => localDateKey(Number((r.trigger as { date: number }).date)) !== today,
      ),
    ).toBe(true);
  });

  test('foreground re-reads the permission and reschedules; background reschedules', async () => {
    await startService();
    mocked.cancelAllScheduledNotificationsAsync.mockClear();
    mocked.getPermissionsAsync.mockClear();
    appStateListener?.('background');
    await settle();
    expect(mocked.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
    expect(mocked.getPermissionsAsync).not.toHaveBeenCalled();
    appStateListener?.('active');
    await settle();
    expect(mocked.getPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(mocked.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(2);
  });

  test('a day that already had a reminder gets no second one', async () => {
    const now = Date.now();
    await AsyncStorage.setItem(NOTIFICATION_STORAGE_KEY, JSON.stringify([now - 1000]));
    await startService();
    const today = localDateKey(now);
    expect(
      scheduled().some((r) => localDateKey(Number((r.trigger as { date: number }).date)) === today),
    ).toBe(false);
    await rescheduleNow(now + 1);
    expect(JSON.parse((await AsyncStorage.getItem(NOTIFICATION_STORAGE_KEY)) ?? '[]')[0]).toBe(
      now - 1000,
    );
  });
});

describe('handler and taps', () => {
  test('no foreground banner while a level is played', async () => {
    await startService();
    const handler = mocked.setNotificationHandler.mock.calls[0]?.[0];
    const notification = {} as Notifications.Notification;
    expect((await handler?.handleNotification(notification))?.shouldShowBanner).toBe(true);
    setPlayActive(true);
    expect((await handler?.handleNotification(notification))?.shouldShowBanner).toBe(false);
    setPlayActive(false);
  });

  test('a tap opens the Daily screen or Home, also when it cold-started the app', async () => {
    const response = (kind: unknown) =>
      ({
        notification: { request: { content: { data: { kind } } } },
      }) as unknown as Notifications.NotificationResponse;
    expect(routeForResponse(response('daily_ready'))).toBe('/daily');
    expect(routeForResponse(response('gift_ready'))).toBe('/');
    expect(routeForResponse(response('bogus'))).toBe('/');

    mocked.getLastNotificationResponse.mockReturnValueOnce(response('streak_risk'));
    await startService();
    expect(router.navigate).toHaveBeenCalledWith('/daily');
    expect(mocked.clearLastNotificationResponse).toHaveBeenCalled();
    const listener = mocked.addNotificationResponseReceivedListener.mock.calls[0]?.[0];
    listener?.(response('comeback'));
    expect(router.navigate).toHaveBeenLastCalledWith('/');
  });
});

describe('soft prompt', () => {
  test('level 3, Not now, then once more at level 15; only Allow asks Android', async () => {
    mocked.getPermissionsAsync.mockResolvedValue(UNDETERMINED);
    await startService();
    expect(shouldOfferSoftPrompt(2)).toBe(false);
    expect(shouldOfferSoftPrompt(3)).toBe(true);
    expect(await answerSoftPrompt(false)).toBe(false);
    expect(mocked.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(useSettingsStore.getState().notificationPrompt).toBe('dismissed');
    expect(shouldOfferSoftPrompt(4)).toBe(false);
    expect(shouldOfferSoftPrompt(15)).toBe(true);

    expect(await answerSoftPrompt(true)).toBe(true);
    await settle();
    expect(mocked.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(useSettingsStore.getState().notificationPrompt).toBe('done');
    expect(scheduled().length).toBeGreaterThan(0);
    expect(shouldOfferSoftPrompt(20)).toBe(false);
  });

  test('not shown when already allowed, or before the permission is known', async () => {
    expect(shouldOfferSoftPrompt(3)).toBe(false);
    await startService();
    expect(shouldOfferSoftPrompt(3)).toBe(false);
  });
});

describe('settings toggle', () => {
  test('off cancels everything; on asks Android when it still can', async () => {
    await startService();
    mocked.scheduleNotificationAsync.mockClear();
    expect(await setNotificationsEnabled(false)).toBe('off');
    expect(useSettingsStore.getState().notifications).toBe(false);
    expect(scheduled()).toHaveLength(0);

    resetNotificationsForTests();
    mocked.getPermissionsAsync.mockResolvedValue(UNDETERMINED);
    mocked.requestPermissionsAsync.mockResolvedValue(
      permission({ status: 'denied', canAskAgain: true }),
    );
    await startService();
    expect(await setNotificationsEnabled(true)).toBe('denied');
    expect(mocked.requestPermissionsAsync).toHaveBeenCalledTimes(1);

    mocked.requestPermissionsAsync.mockResolvedValue(GRANTED);
    expect(await setNotificationsEnabled(true)).toBe('on');
    expect(scheduled().length).toBeGreaterThan(0);
  });

  test('blocked in Android settings: no system request, the caller opens the app settings', async () => {
    mocked.getPermissionsAsync.mockResolvedValue(BLOCKED);
    await startService();
    expect(await setNotificationsEnabled(true)).toBe('blocked');
    expect(mocked.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(shouldOfferSoftPrompt(3)).toBe(false);
    const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    await openNotificationSettings();
    expect(open).toHaveBeenCalled();
  });
});
