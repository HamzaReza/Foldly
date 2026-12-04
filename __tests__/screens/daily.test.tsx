import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Share } from 'react-native';

import DailyScreen from '../../app/daily';
import { initI18n } from '../../src/i18n';
import { useGameStore } from '../../src/state/gameStore';
import { createDefaultProgress } from '../../src/state/progressModel';
import { useProgressStore } from '../../src/state/progressStore';
import { localDateKey } from '../../src/utils/date';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
// Only the parts the toast uses: entering/exiting animations are plain Views here.
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const animation = { duration: () => animation };
  return {
    __esModule: true,
    default: { View },
    FadeIn: animation,
    FadeOut: animation,
    ZoomIn: animation,
    useReducedMotion: () => false,
  };
});
// Firebase stays out of these tests (account and leaderboard UI: account.test.tsx).
jest.mock('../../src/services/account', () => ({
  signIn: jest.fn(),
  signOut: jest.fn(),
  deleteAccount: jest.fn(),
}));
jest.mock('../../src/services/leaderboard', () => ({
  useDailyLeaderboard: () => ({ status: 'disabled', board: null, refresh: () => undefined }),
}));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), canGoBack: () => true, replace: jest.fn(), push: mockPush }),
}));

const NOW = new Date(2026, 11, 4, 12, 0);
const TODAY = '2026-12-04';

beforeAll(async () => {
  await initI18n('en');
});

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  mockPush.mockClear();
  await act(() => {
    useProgressStore.setState(createDefaultProgress(NOW.getTime()));
    useGameStore.setState({ snapshot: null, daily: null, lastPlayed: 'level', dailyReplays: {} });
  });
});

afterEach(() => {
  jest.useRealTimers();
});

test('open: Play starts today’s daily; streaks, chest and calendar show', async () => {
  expect(localDateKey(Date.now())).toBe(TODAY);
  await act(() =>
    useProgressStore.setState({ streak: 6, bestStreak: 9, lastDailyDate: '2026-12-03' }),
  );
  await render(<DailyScreen />);
  expect(screen.getByText('Daily puzzle')).toBeTruthy();
  expect(screen.getByLabelText('Current streak: 6 days')).toBeTruthy();
  expect(screen.getByLabelText('Longest streak: 9 days')).toBeTruthy();
  expect(screen.getByText('Chest in 1 day')).toBeTruthy();
  expect(screen.getByText('December 2026')).toBeTruthy();
  expect(screen.queryByTestId('daily-share')).toBeNull();
  await fireEvent.press(screen.getByTestId('daily-play'));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/play', params: { daily: '1' } });
});

test('a daily in progress offers Resume', async () => {
  await act(() => useGameStore.setState({ daily: { dateKey: TODAY, log: [['h']] } }));
  await render(<DailyScreen />);
  expect(screen.getByText('Resume')).toBeTruthy();
});

test('done: the result, Share with the emoji text, Practice and the calendar mark', async () => {
  const share = jest
    .spyOn(Share, 'share')
    .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
  await act(() => {
    useProgressStore.setState({
      streak: 7,
      bestStreak: 7,
      lastDailyDate: TODAY,
      dailyHistory: { [TODAY]: { actions: 5, stars: 3, verified: false } },
    });
    useGameStore.setState({
      dailyReplays: { [TODAY]: [['f', 0, 1, 0], ['h'], ['p', 0, 0], ['u'], ['p', 1, 0]] },
    });
  });
  await render(<DailyScreen />);
  expect(screen.getByText('Solved in 5 actions')).toBeTruthy();
  expect(screen.getByText('Chest opened today!')).toBeTruthy();
  expect(screen.getByTestId(`daily-day-done-${TODAY}`)).toBeTruthy();
  await fireEvent.press(screen.getByTestId('daily-share'));
  expect(share).toHaveBeenCalledWith({
    message: `Foldly Daily ${TODAY} ⭐⭐⭐ 5 actions\n🟦🟥↩️🟥`,
  });
  await fireEvent.press(screen.getByTestId('daily-practice'));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/play', params: { daily: '1' } });
  share.mockRestore();
});
