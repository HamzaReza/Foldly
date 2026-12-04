import { act, fireEvent, render, screen } from '@testing-library/react-native';

import ThemesScreen from '../../app/themes';
import { initI18n } from '../../src/i18n';
import { resolveBoardSkin, SKIN_IDS } from '../../src/render/skins';
import { createDefaultProgress } from '../../src/state/progressModel';
import { useProgressStore } from '../../src/state/progressStore';
import { useSettingsStore } from '../../src/state/settingsStore';
import { shapeStatus, skinStatus, themeGridColumns } from '../../src/ui/themes/themeItems';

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
  useRouter: () => ({ back: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
}));
// Skia has no renderer in Jest; the preview is covered on device.
jest.mock('../../src/ui/themes/ThemePreview', () => ({ ThemePreview: () => null }));

const setProgress = (patch: Partial<ReturnType<typeof createDefaultProgress>>) =>
  act(() => useProgressStore.setState({ ...createDefaultProgress(Date.now()), ...patch }));

beforeAll(async () => {
  await initI18n('en');
});

beforeEach(async () => {
  jest.useFakeTimers();
  await setProgress({});
  await act(() => useSettingsStore.setState({ highContrast: false }));
});

afterEach(() => {
  jest.useRealTimers();
});

describe('Themes view model', () => {
  test('card states follow the skin and shape rules', () => {
    expect(skinStatus('notebook', [], false, 'notebook')).toEqual({ kind: 'inUse' });
    expect(skinStatus('notebook', [], false, 'kraft')).toEqual({ kind: 'owned' });
    expect(skinStatus('kraft', [], false, 'notebook')).toEqual({ kind: 'coins', price: 300 });
    expect(skinStatus('kraft', ['kraft'], false, 'notebook')).toEqual({ kind: 'owned' });
    expect(skinStatus('aurora', [], false, 'notebook')).toEqual({ kind: 'starterPack' });
    expect(skinStatus('aurora', ['aurora'], false, 'notebook')).toEqual({ kind: 'owned' });
    expect(skinStatus('gold', [], false, 'notebook')).toEqual({ kind: 'vip' });
    expect(skinStatus('gold', [], true, 'notebook')).toEqual({ kind: 'owned' });
    expect(shapeStatus('circle', [], 'circle')).toEqual({ kind: 'inUse' });
    expect(shapeStatus('star', [], 'circle')).toEqual({ kind: 'coins', price: 200 });
    expect(shapeStatus('diamond', ['diamond'], 'circle')).toEqual({ kind: 'owned' });
    expect(themeGridColumns(360)).toBe(2);
    expect(themeGridColumns(800)).toBe(3);
  });

  test('previews of every skin can show high contrast', () => {
    for (const id of SKIN_IDS) {
      const skin = resolveBoardSkin(id, SKIN_IDS, true, true);
      expect(skin.id).toBe(id);
      expect(skin.noise).toBe(0);
    }
  });
});

describe('Themes screen', () => {
  test('lists every skin and shape with its state', async () => {
    await render(<ThemesScreen />);
    expect(screen.getByLabelText('Notebook paper, in use')).toBeTruthy();
    expect(screen.getByLabelText('Kraft paper, locked, unlock for 300 coins')).toBeTruthy();
    expect(screen.getByLabelText('Sunset paper, locked, unlock for 1,000 coins')).toBeTruthy();
    expect(screen.getByLabelText('Aurora paper, comes with the Starter Pack')).toBeTruthy();
    expect(screen.getByLabelText('Gold paper, included with VIP')).toBeTruthy();
    expect(screen.getByLabelText('Circle holes, in use')).toBeTruthy();
    expect(screen.getByLabelText('Diamond holes, locked, unlock for 500 coins')).toBeTruthy();
    expect(screen.getByText('Starter Pack')).toBeTruthy();
    expect(screen.getByText('VIP')).toBeTruthy();
    expect(screen.getByText('1,000')).toBeTruthy();
  });

  test('unlocks a skin after confirming, spends the coins and puts it in use', async () => {
    await setProgress({ coins: 450 });
    await render(<ThemesScreen />);
    await fireEvent.press(screen.getByTestId('theme-skin-kraft'));
    expect(screen.getByText('Unlock Kraft?')).toBeTruthy();
    expect(screen.getByText("This costs 300 coins. You'll have 150 left.")).toBeTruthy();
    await fireEvent.press(screen.getByText('Unlock for 300'));
    const state = useProgressStore.getState();
    expect(state.coins).toBe(150);
    expect(state.ownedSkins).toContain('kraft');
    expect(state.activeSkin).toBe('kraft');
    expect(screen.queryByTestId('unlock-dialog')).toBeNull();
    expect(screen.getByText('Kraft unlocked.')).toBeTruthy();
    expect(screen.getByLabelText('Kraft paper, in use')).toBeTruthy();
  });

  test('"Not now" spends nothing', async () => {
    await setProgress({ coins: 450 });
    await render(<ThemesScreen />);
    await fireEvent.press(screen.getByTestId('theme-shape-star'));
    expect(screen.getByText('Unlock Star?')).toBeTruthy();
    await fireEvent.press(screen.getByText('Not now'));
    expect(useProgressStore.getState().coins).toBe(450);
    expect(useProgressStore.getState().ownedShapes).not.toContain('star');
  });

  test('unlocks a hole shape', async () => {
    await setProgress({ coins: 200 });
    await render(<ThemesScreen />);
    await fireEvent.press(screen.getByTestId('theme-shape-star'));
    await fireEvent.press(screen.getByText('Unlock for 200'));
    const state = useProgressStore.getState();
    expect(state.coins).toBe(0);
    expect(state.ownedShapes).toContain('star');
    expect(state.activeShape).toBe('star');
  });

  test('short of coins: a not-enough-coins dialog with Close only, nothing spent', async () => {
    await setProgress({ coins: 120 });
    await render(<ThemesScreen />);
    await fireEvent.press(screen.getByTestId('theme-skin-washi'));
    expect(screen.getByText('Not enough coins')).toBeTruthy();
    expect(screen.getByText('Washi costs 400 coins. You have 120.')).toBeTruthy();
    expect(screen.queryByText(/shop/i)).toBeNull();
    await fireEvent.press(screen.getByText('Close'));
    expect(screen.queryByTestId('not-enough-coins-dialog')).toBeNull();
    expect(useProgressStore.getState().coins).toBe(120);
  });

  test('a refusal at confirm time (coins spent elsewhere) shows not-enough-coins', async () => {
    await setProgress({ coins: 300 });
    await render(<ThemesScreen />);
    await fireEvent.press(screen.getByTestId('theme-skin-kraft'));
    await act(() => useProgressStore.setState({ coins: 50 }));
    await fireEvent.press(screen.getByText('Unlock for 300'));
    expect(screen.getByTestId('not-enough-coins-dialog')).toBeTruthy();
    expect(useProgressStore.getState().ownedSkins).not.toContain('kraft');
  });

  test('Aurora and Gold are not sold for coins', async () => {
    await setProgress({ coins: 5000 });
    await render(<ThemesScreen />);
    await fireEvent.press(screen.getByTestId('theme-skin-aurora'));
    expect(screen.getByText('Aurora paper comes with the Starter Pack.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Close'));
    await fireEvent.press(screen.getByTestId('theme-skin-gold'));
    expect(screen.getByText('Gold paper is included with VIP.')).toBeTruthy();
    expect(useProgressStore.getState().coins).toBe(5000);
  });

  test('tapping an owned item selects it; Gold with VIP is selectable', async () => {
    await setProgress({
      ownedSkins: ['notebook', 'pastel'],
      entitlements: { noAds: false, vip: true },
    });
    await render(<ThemesScreen />);
    await fireEvent.press(screen.getByTestId('theme-skin-pastel'));
    expect(useProgressStore.getState().activeSkin).toBe('pastel');
    await fireEvent.press(screen.getByTestId('theme-skin-gold'));
    expect(useProgressStore.getState().activeSkin).toBe('gold');
    expect(screen.getByLabelText('Gold paper, in use')).toBeTruthy();
  });

  test('a lapsed VIP Gold choice shows Notebook in use, as the board draws it', async () => {
    await setProgress({ activeSkin: 'gold' });
    await render(<ThemesScreen />);
    expect(screen.getByLabelText('Notebook paper, in use')).toBeTruthy();
    expect(screen.getByLabelText('Gold paper, included with VIP')).toBeTruthy();
  });
});
