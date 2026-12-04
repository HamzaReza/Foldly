import { act, fireEvent, render, screen } from '@testing-library/react-native';

import DailyScreen from '../../app/daily';
import Home from '../../app/index';
import SettingsScreen from '../../app/settings';
import { initI18n } from '../../src/i18n';
import { deleteAccount, signIn, signOut } from '../../src/services/account';
import type { BoardState, DailyBoard, LeaderboardEntry } from '../../src/services/leaderboard';
import { useAccountStore } from '../../src/state/accountStore';
import { useGameStore } from '../../src/state/gameStore';
import { createDefaultProgress } from '../../src/state/progressModel';
import { useProgressStore } from '../../src/state/progressStore';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
// Only the parts the dialogs and toasts use: entering/exiting animations are plain Views here.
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
jest.mock('expo-router', () => ({
  useRouter: () => ({
    back: jest.fn(),
    canGoBack: () => true,
    replace: jest.fn(),
    push: jest.fn(),
  }),
  useFocusEffect: () => undefined,
}));
jest.mock('expo-linking', () => ({ getLinkingURL: () => null }));
// Home stays put (no jump into a level) as after a launch through a link.
jest.mock('../../src/ui/home/launch', () => ({ launchedIntoRoute: () => true }));
// Animated Home pieces (covered on device); the sign-in card is what these tests look at.
jest.mock('../../src/ui/home/FoldingLogo', () => ({ FoldingLogo: () => null }));
jest.mock('../../src/ui/home/GiftButton', () => ({ GiftButton: () => null }));
jest.mock('../../src/ui/home/GiftDialog', () => ({ GiftDialog: () => null }));
jest.mock('../../src/services/account', () => ({
  signIn: jest.fn(),
  signOut: jest.fn(),
  deleteAccount: jest.fn(),
}));
const mockBoard: { current: BoardState } = {
  current: { status: 'disabled', board: null, refresh: () => undefined },
};
jest.mock('../../src/services/leaderboard', () => ({
  useDailyLeaderboard: () => mockBoard.current,
}));

const mockSignIn = signIn as jest.MockedFunction<typeof signIn>;
const mockSignOut = signOut as jest.MockedFunction<typeof signOut>;
const mockDelete = deleteAccount as jest.MockedFunction<typeof deleteAccount>;

const NOW = new Date(2026, 11, 5, 15, 0);
const TODAY = '2026-12-05';
const USER = {
  uid: 'me',
  displayName: 'Hana Kim',
  email: 'hana@example.com',
  photoURL: null,
};

const setAccount = (patch: Partial<ReturnType<typeof useAccountStore.getState>>) =>
  act(() => useAccountStore.setState(patch));

beforeAll(async () => {
  await initI18n('en');
});

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  mockSignIn.mockReset();
  mockSignOut.mockReset();
  mockDelete.mockReset();
  mockBoard.current = { status: 'disabled', board: null, refresh: () => undefined };
  await act(() => {
    useProgressStore.setState(createDefaultProgress(NOW.getTime()));
    useGameStore.setState({ snapshot: null, daily: null, lastPlayed: 'level', dailyReplays: {} });
    useAccountStore.setState({
      status: 'guest',
      user: null,
      syncState: 'idle',
      lastSyncAt: null,
      signInCardDismissed: false,
    });
  });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('Settings → Account', () => {
  test('without Firebase the section only says sign-in is unavailable', async () => {
    await setAccount({ status: 'disabled' });
    await render(<SettingsScreen />);
    expect(screen.getByText('Account')).toBeTruthy();
    expect(screen.getByTestId('account-unavailable')).toBeTruthy();
    expect(screen.queryByTestId('account-sign-in')).toBeNull();
  });

  test('a guest signs in with Google; each failure gets its own toast', async () => {
    await render(<SettingsScreen />);
    expect(screen.getByText(/join the daily leaderboard/)).toBeTruthy();

    mockSignIn.mockResolvedValueOnce({ ok: false, reason: 'cancelled' });
    await fireEvent.press(screen.getByLabelText('Sign in with Google'));
    expect(mockSignIn).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Sign-in cancelled.')).toBeTruthy();

    mockSignIn.mockResolvedValueOnce({ ok: false, reason: 'noPlayServices' });
    await fireEvent.press(screen.getByLabelText('Sign in with Google'));
    expect(screen.getByText(/needs Google Play services/)).toBeTruthy();

    mockSignIn.mockResolvedValueOnce({ ok: false, reason: 'network' });
    await fireEvent.press(screen.getByLabelText('Sign in with Google'));
    expect(screen.getByText('No connection. Check your internet and try again.')).toBeTruthy();

    mockSignIn.mockImplementationOnce(async () => {
      useAccountStore.setState({ status: 'signedIn', user: USER });
      return { ok: true };
    });
    await fireEvent.press(screen.getByLabelText('Sign in with Google'));
    expect(screen.getByText('Signed in as Hana Kim. Your progress is backed up.')).toBeTruthy();
    expect(screen.getByText('hana@example.com')).toBeTruthy();
  });

  test('while signing in the row is busy and disabled', async () => {
    await setAccount({ status: 'signingIn' });
    await render(<SettingsScreen />);
    const row = screen.getByTestId('account-sign-in');
    expect(row.props.accessibilityState).toEqual({ disabled: true, busy: true });
    expect(screen.getByText('Signing in…')).toBeTruthy();
  });

  test('signed in: the account, its last sync, sign out keeps local progress', async () => {
    await act(() => useProgressStore.setState({ level: 30 }));
    await setAccount({
      status: 'signedIn',
      user: USER,
      lastSyncAt: new Date(2026, 11, 5, 14, 5).getTime(),
    });
    await render(<SettingsScreen />);
    expect(screen.getByText('Hana Kim')).toBeTruthy();
    expect(screen.getByText(/^Last synced 2:05/)).toBeTruthy();
    expect(screen.getByText(/Reset progress clears it/)).toBeTruthy();

    mockSignOut.mockImplementationOnce(async () => {
      useAccountStore.setState({ status: 'guest', user: null });
    });
    await fireEvent.press(screen.getByTestId('account-sign-out'));
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Signed out. Your progress stays on this phone.')).toBeTruthy();
    expect(screen.getByLabelText('Sign in with Google')).toBeTruthy();
    expect(useProgressStore.getState().level).toBe(30);
  });

  test('sync errors show in the account row', async () => {
    await setAccount({ status: 'signedIn', user: USER, syncState: 'error' });
    await render(<SettingsScreen />);
    expect(screen.getByText("Couldn't sync. It will try again later.")).toBeTruthy();
  });

  test('delete account needs two confirmations; the second names what is deleted', async () => {
    await setAccount({ status: 'signedIn', user: USER });
    await render(<SettingsScreen />);
    await fireEvent.press(screen.getByTestId('account-delete'));
    expect(screen.getByText('Delete account and data?')).toBeTruthy();
    await fireEvent.press(screen.getByText('Continue'));
    expect(screen.getByText('Are you sure?')).toBeTruthy();
    expect(screen.getByText(/The account hana@example.com, its cloud save/)).toBeTruthy();
    expect(mockDelete).not.toHaveBeenCalled();

    mockDelete.mockImplementationOnce(async () => {
      useAccountStore.setState({ status: 'guest', user: null });
      return { ok: true };
    });
    await fireEvent.press(screen.getByText('Delete forever'));
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('delete-dialog-2')).toBeNull();
    expect(screen.getByText(/Your account and its online data were deleted/)).toBeTruthy();
  });

  test('a failed delete explains why; Keep account cancels either step', async () => {
    await setAccount({ status: 'signedIn', user: USER });
    await render(<SettingsScreen />);
    await fireEvent.press(screen.getByTestId('account-delete'));
    await fireEvent.press(screen.getByText('Keep account'));
    expect(screen.queryByTestId('delete-dialog-1')).toBeNull();

    await fireEvent.press(screen.getByTestId('account-delete'));
    await fireEvent.press(screen.getByText('Continue'));
    await fireEvent.press(screen.getByText('Keep account'));
    expect(screen.queryByTestId('delete-dialog-2')).toBeNull();
    expect(mockDelete).not.toHaveBeenCalled();

    mockDelete.mockResolvedValueOnce({ ok: false, reason: 'requiresRecentLogin' });
    await fireEvent.press(screen.getByTestId('account-delete'));
    await fireEvent.press(screen.getByText('Continue'));
    await fireEvent.press(screen.getByText('Delete forever'));
    expect(screen.getByText(/sign out and sign in again, then delete/)).toBeTruthy();
    expect(useAccountStore.getState().status).toBe('signedIn');
  });
});

describe('Home sign-in card', () => {
  test('appears for guests from level 6 and stays dismissed', async () => {
    await act(() => useProgressStore.setState({ level: 5, tutorialDone: true }));
    const view = await render(<Home />);
    expect(screen.queryByTestId('sign-in-card')).toBeNull();
    await act(() => useProgressStore.setState({ level: 6 }));
    expect(screen.getByText('Sign in to keep your coins and join the leaderboard')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Close the sign-in card'));
    expect(useAccountStore.getState().signInCardDismissed).toBe(true);
    expect(screen.queryByTestId('sign-in-card')).toBeNull();
    view.unmount();
  });

  test('signs in from the card; hidden when signed in or unavailable', async () => {
    await act(() => useProgressStore.setState({ level: 12, tutorialDone: true }));
    await render(<Home />);
    mockSignIn.mockImplementationOnce(async () => {
      useAccountStore.setState({ status: 'signedIn', user: USER });
      return { ok: true };
    });
    await fireEvent.press(screen.getByTestId('sign-in-card-button'));
    expect(mockSignIn).toHaveBeenCalled();
    expect(screen.queryByTestId('sign-in-card')).toBeNull();
    await setAccount({ status: 'disabled', user: null });
    expect(screen.queryByTestId('sign-in-card')).toBeNull();
  });
});

const entry = (uid: string, actions: number, extra: Partial<LeaderboardEntry> = {}) => ({
  uid,
  displayName: `Player ${uid.toUpperCase()}.`,
  region: 'FR',
  actions,
  stars: 2 as const,
  createdAt: 1,
  ...extra,
});

const makeBoard = (extra: Partial<DailyBoard> = {}): DailyBoard => ({
  dateKey: TODAY,
  top: [entry('a', 7, { stars: 3 }), entry('b', 9, { region: null })],
  me: null,
  rank: null,
  fetchedAt: new Date(2026, 11, 5, 14, 30).getTime(),
  fromCache: false,
  ...extra,
});

describe('Daily leaderboard', () => {
  test('hidden when the leaderboard is unavailable', async () => {
    await setAccount({ status: 'disabled' });
    await render(<DailyScreen />);
    expect(screen.queryByTestId('daily-leaderboard')).toBeNull();
  });

  test('loading, then an error with a retry', async () => {
    mockBoard.current = { status: 'loading', board: null, refresh: () => undefined };
    const view = await render(<DailyScreen />);
    expect(screen.getByText('Loading the leaderboard…')).toBeTruthy();

    const refresh = jest.fn();
    mockBoard.current = { status: 'error', board: null, refresh };
    await view.rerender(<DailyScreen />);
    expect(screen.getByTestId('leaderboard-error')).toBeTruthy();
    await fireEvent.press(screen.getByText('Retry'));
    expect(refresh).toHaveBeenCalled();
  });

  test('guests read the board and get a sign-in prompt', async () => {
    mockBoard.current = { status: 'ready', board: makeBoard(), refresh: () => undefined };
    await render(<DailyScreen />);
    expect(screen.getByTestId('leaderboard-sign-in')).toBeTruthy();
    expect(
      screen.getByLabelText(/^Rank 1, Player A\., (France|FR), 7 actions, 3 of 3 stars$/),
    ).toBeTruthy();
    expect(screen.getByLabelText('Rank 2, Player B., 9 actions, 2 of 3 stars')).toBeTruthy();
    expect(screen.getByText('🇫🇷')).toBeTruthy();
    expect(screen.getByText('Updated 2:30 PM')).toBeTruthy();
    mockSignIn.mockResolvedValueOnce({ ok: false, reason: 'network' });
    await fireEvent.press(screen.getByTestId('leaderboard-sign-in-button'));
    expect(mockSignIn).toHaveBeenCalled();
    expect(screen.getByText('No connection. Check your internet and try again.')).toBeTruthy();
  });

  test('own row highlighted in the top list', async () => {
    await setAccount({ status: 'signedIn', user: { ...USER, uid: 'b' } });
    mockBoard.current = {
      status: 'ready',
      board: makeBoard({ me: entry('b', 9, { region: null }), rank: 2 }),
      refresh: () => undefined,
    };
    await render(<DailyScreen />);
    expect(screen.queryByTestId('leaderboard-sign-in')).toBeNull();
    expect(screen.getByTestId('leaderboard-me').props.accessibilityLabel).toBe(
      'Rank 2, Player B., 9 actions, 2 of 3 stars, You',
    );
    expect(screen.queryByTestId('leaderboard-own')).toBeNull();
  });

  test('own rank below the top list; offline boards say when they were loaded', async () => {
    await setAccount({ status: 'signedIn', user: USER });
    mockBoard.current = {
      status: 'error',
      board: makeBoard({ me: entry('me', 40), rank: 123, fromCache: true }),
      refresh: () => undefined,
    };
    await render(<DailyScreen />);
    expect(screen.getByTestId('leaderboard-own').props.accessibilityLabel).toMatch(
      /^Rank 123, Player ME\., .*40 actions, 2 of 3 stars, You$/,
    );
    expect(screen.getByText('123')).toBeTruthy();
    expect(screen.getByText('Offline. Last updated 2:30 PM')).toBeTruthy();
  });

  test('signed in without an entry: pending after a scored daily, empty board', async () => {
    await setAccount({ status: 'signedIn', user: USER });
    await act(() =>
      useProgressStore.setState({
        dailyHistory: { [TODAY]: { actions: 6, stars: 3, verified: false } },
        lastDailyDate: TODAY,
        streak: 1,
      }),
    );
    mockBoard.current = {
      status: 'ready',
      board: makeBoard({ top: [] }),
      refresh: () => undefined,
    };
    await render(<DailyScreen />);
    expect(screen.getByText('No verified scores yet today. Be the first!')).toBeTruthy();
    expect(screen.getByText("Your score shows here once it's verified.")).toBeTruthy();
  });

  test('pull to refresh loads at most every 30 s', async () => {
    const refresh = jest.fn();
    mockBoard.current = {
      status: 'ready',
      board: makeBoard({ fetchedAt: NOW.getTime() - 10_000 }),
      refresh,
    };
    const pull = () =>
      act(() => screen.getByTestId('daily-scroll').props.refreshControl.props.onRefresh());
    const view = await render(<DailyScreen />);
    await pull();
    expect(refresh).not.toHaveBeenCalled();

    mockBoard.current = {
      ...mockBoard.current,
      board: makeBoard({ fetchedAt: NOW.getTime() - 31_000 }),
    };
    await view.rerender(<DailyScreen />);
    await pull();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('daily-scroll').props.refreshControl.props.refreshing).toBe(true);
  });
});
