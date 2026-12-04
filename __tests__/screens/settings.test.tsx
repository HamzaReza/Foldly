import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import SettingsScreen from '../../app/settings';
import { i18n, initI18n } from '../../src/i18n';
import { createDefaultProgress } from '../../src/state/progressModel';
import { useGameStore } from '../../src/state/gameStore';
import { useProgressStore } from '../../src/state/progressStore';
import { DEFAULT_SETTINGS } from '../../src/state/settingsModel';
import { useSettingsStore } from '../../src/state/settingsStore';
import { PauseOverlay } from '../../src/ui/game/PauseOverlay';
import { APP_LANGUAGES, nativeLanguageName } from '../../src/ui/settings/languages';
import { resolveSettingsLinks, SETTINGS_LINKS, supportMailto } from '../../src/ui/settings/links';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
// Firebase stays out of these tests (account and leaderboard UI: account.test.tsx).
jest.mock('../../src/services/account', () => ({
  signIn: jest.fn(),
  signOut: jest.fn(),
  deleteAccount: jest.fn(),
}));
jest.mock('../../src/services/leaderboard', () => ({
  useDailyLeaderboard: () => ({ status: 'disabled', board: null, refresh: () => undefined }),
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
  useRouter: () => ({ back: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
}));

beforeAll(async () => {
  await initI18n('en');
});

beforeEach(async () => {
  jest.useFakeTimers();
  await act(() => {
    useProgressStore.setState(createDefaultProgress(Date.now()));
    useSettingsStore.setState(DEFAULT_SETTINGS);
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('Settings helpers', () => {
  test('System plus the 13 app languages, each in its own name', () => {
    expect(APP_LANGUAGES.map((l) => l.tag)).toEqual([
      'en',
      'es',
      'pt-BR',
      'fr',
      'de',
      'it',
      'ru',
      'tr',
      'id',
      'ar',
      'hi',
      'ja',
      'ko',
    ]);
    expect(nativeLanguageName('ja')).toBe('日本語');
    expect(nativeLanguageName('system')).toBeNull();
  });

  test('legal links fall back to the Hosting pages; support hides without an address', () => {
    expect(resolveSettingsLinks({})).toEqual({
      privacyUrl: 'https://foldly-app.web.app/privacy',
      termsUrl: 'https://foldly-app.web.app/terms',
      supportEmail: null,
    });
    expect(
      resolveSettingsLinks({
        privacyUrl: ' https://x.test/p ',
        termsUrl: 'https://x.test/t',
        supportEmail: '  ',
      }),
    ).toEqual({ privacyUrl: 'https://x.test/p', termsUrl: 'https://x.test/t', supportEmail: null });
    expect(supportMailto('help@x.test', 'Foldly support (1.0.0)')).toBe(
      'mailto:help@x.test?subject=Foldly%20support%20(1.0.0)',
    );
  });
});

describe('Settings screen', () => {
  test('sound, vibration and high contrast toggles write the settings store', async () => {
    await render(<SettingsScreen />);
    await fireEvent(screen.getByLabelText('Sound'), 'valueChange', false);
    await fireEvent(screen.getByLabelText('Vibration'), 'valueChange', false);
    await fireEvent(screen.getByLabelText('High contrast'), 'valueChange', true);
    const s = useSettingsStore.getState();
    expect(s.sound).toBe(false);
    expect(s.vibration).toBe(false);
    expect(s.highContrast).toBe(true);
    expect(screen.getByText(/Color-blind aids are always on/)).toBeTruthy();
  });

  test('reduced motion and performance mode', async () => {
    await render(<SettingsScreen />);
    await fireEvent.press(screen.getByLabelText('Reduced motion: On'));
    await fireEvent.press(screen.getByLabelText('Performance mode: Low'));
    expect(useSettingsStore.getState().reducedMotion).toBe('on');
    expect(useSettingsStore.getState().quality).toBe('low');
  });

  test('the auto performance note says when the phone was downgraded', async () => {
    await act(() => useSettingsStore.setState({ autoQualityDowngraded: true }));
    await render(<SettingsScreen />);
    expect(screen.getByText(/Auto switched to Low/)).toBeTruthy();
  });

  test('language: pick from System + 13; another language persists and loads its strings', async () => {
    await render(<SettingsScreen />);
    expect(screen.getByLabelText('Language, System (English)')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('settings-language'));
    expect(screen.getByTestId('language-system')).toBeTruthy();
    for (const language of APP_LANGUAGES) {
      expect(screen.getByText(language.nativeName)).toBeTruthy();
    }
    await fireEvent.press(screen.getByText('Español'));
    expect(useSettingsStore.getState().language).toBe('es');
    expect(screen.queryByTestId('language-dialog')).toBeNull();
    expect(screen.getByLabelText('Language, Español')).toBeTruthy();
    // The root layout re-runs initI18n on this change.
    await initI18n('es');
    expect(i18n.t('settings.title')).toBe('Ajustes');
    await initI18n('en');
    expect(i18n.t('settings.title')).toBe('Settings');
  });

  test('legal links open in the browser', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<SettingsScreen />);
    await fireEvent.press(screen.getByTestId('settings-privacy'));
    await fireEvent.press(screen.getByTestId('settings-terms'));
    expect(open).toHaveBeenNthCalledWith(1, SETTINGS_LINKS.privacyUrl);
    expect(open).toHaveBeenNthCalledWith(2, SETTINGS_LINKS.termsUrl);
    expect(screen.queryByTestId('settings-support') !== null).toBe(
      SETTINGS_LINKS.supportEmail !== null,
    );
  });

  test('reset progress needs two confirmations, then resets and clears the saved level', async () => {
    await act(() => {
      useProgressStore.setState({ level: 42, coins: 900, ownedSkins: ['notebook', 'kraft'] });
      useGameStore.setState({ snapshot: { level: 42 } as never });
    });
    await render(<SettingsScreen />);
    await fireEvent.press(screen.getByTestId('settings-reset'));
    expect(screen.getByText('Reset progress?')).toBeTruthy();
    await fireEvent.press(screen.getByText('Continue'));
    expect(screen.getByText('Erase everything?')).toBeTruthy();
    expect(useProgressStore.getState().level).toBe(42);
    await fireEvent.press(screen.getByText('Erase progress'));
    const progress = useProgressStore.getState();
    expect(progress.level).toBe(1);
    expect(progress.coins).toBe(createDefaultProgress(0).coins);
    expect(progress.ownedSkins).not.toContain('kraft');
    expect(useGameStore.getState().snapshot).toBeNull();
    expect(screen.getByText('Progress reset.')).toBeTruthy();
  });

  test('cancelling either confirmation keeps progress', async () => {
    await act(() => useProgressStore.setState({ level: 42 }));
    await render(<SettingsScreen />);
    await fireEvent.press(screen.getByTestId('settings-reset'));
    await fireEvent.press(screen.getByText('Keep progress'));
    expect(screen.queryByTestId('reset-dialog-1')).toBeNull();
    await fireEvent.press(screen.getByTestId('settings-reset'));
    await fireEvent.press(screen.getByText('Continue'));
    await fireEvent.press(screen.getByText('Keep progress'));
    expect(screen.queryByTestId('reset-dialog-2')).toBeNull();
    expect(useProgressStore.getState().level).toBe(42);
  });
});

describe('Pause overlay', () => {
  test('keeps Sound and Vibration; motion and performance moved to Settings', async () => {
    const onResume = jest.fn();
    await render(
      <PauseOverlay
        reducedMotion={false}
        onResume={onResume}
        onRestart={jest.fn()}
        onHome={jest.fn()}
      />,
    );
    expect(screen.getByLabelText('Sound')).toBeTruthy();
    expect(screen.getByLabelText('Vibration')).toBeTruthy();
    expect(screen.getByText('Restart')).toBeTruthy();
    expect(screen.getByText('Home')).toBeTruthy();
    expect(screen.queryByText('Reduced motion')).toBeNull();
    expect(screen.queryByText('Performance')).toBeNull();
    await fireEvent.press(screen.getByText('Resume'));
    expect(onResume).toHaveBeenCalled();
  });
});
