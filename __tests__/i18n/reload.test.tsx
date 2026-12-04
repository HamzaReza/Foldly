import { act, render, screen } from '@testing-library/react-native';
import { memo } from 'react';
import { Text } from 'react-native';
import { useTranslation } from 'react-i18next';

import { i18n, initI18n } from '../../src/i18n';

/** Like the Home logo: memoised, so only i18next's own event can re-render it. */
const Tagline = memo(function Tagline() {
  const { t } = useTranslation();
  return <Text>{t('home.tagline')}</Text>;
});

/** The module as Fast Refresh re-runs it after an edit to it or to a locale file. */
function reloadI18nModule(): typeof import('../../src/i18n') {
  let reloaded: typeof import('../../src/i18n') | undefined;
  jest.isolateModules(() => {
    reloaded = jest.requireActual<typeof import('../../src/i18n')>('../../src/i18n');
  });
  if (!reloaded) throw new Error('i18n module did not load');
  return reloaded;
}

describe('i18n after the module is re-run (Fast Refresh)', () => {
  beforeAll(async () => {
    await initI18n('en');
  });

  afterAll(async () => {
    await initI18n('en');
  });

  it('keeps the one instance, so mounted screens still follow language changes', async () => {
    await render(<Tagline />);
    expect(screen.getByText('Fold, punch, unfold.')).toBeTruthy();

    const reloaded = reloadI18nModule();
    expect(reloaded.i18n).toBe(i18n);

    await act(async () => {
      await reloaded.initI18n('de');
    });
    expect(screen.getByText('Falten, stanzen, entfalten.')).toBeTruthy();

    await act(async () => {
      await reloaded.initI18n('en');
    });
    expect(screen.getByText('Fold, punch, unfold.')).toBeTruthy();
  });
});
