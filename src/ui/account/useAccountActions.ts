import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { deleteAccount, signIn, signOut } from '@/services/account';
import { useAccountStore } from '@/state/accountStore';

import { deleteMessageKey, signInMessageKey } from './accountView';

/**
 * Sign-in, sign-out and account deletion for a screen, each ending in a localized toast
 * (spec §20.2: cancel, missing Play Services and network errors get their own message). The
 * services never throw; a second tap while one runs is ignored.
 */
export function useAccountActions(showToast: (text: string) => void) {
  const { t } = useTranslation();
  const [pending, setPending] = useState<'signOut' | 'delete' | null>(null);
  const running = useRef(false);

  const startSignIn = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      const result = await signIn();
      const name = useAccountStore.getState().user?.displayName ?? null;
      const key = signInMessageKey(result);
      showToast(
        key === 'account.signedIn' && name !== null ? t('account.signedInAs', { name }) : t(key),
      );
    } finally {
      running.current = false;
    }
  }, [showToast, t]);

  const startSignOut = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setPending('signOut');
    try {
      await signOut();
      showToast(t('account.signedOut'));
    } finally {
      running.current = false;
      setPending(null);
    }
  }, [showToast, t]);

  /** Resolves true once the account is deleted (the caller closes its dialog either way). */
  const startDelete = useCallback(async (): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    setPending('delete');
    try {
      const result = await deleteAccount();
      showToast(t(deleteMessageKey(result)));
      return result.ok;
    } finally {
      running.current = false;
      setPending(null);
    }
  }, [showToast, t]);

  return {
    signIn: startSignIn,
    signOut: startSignOut,
    deleteAccount: startDelete,
    signingOut: pending === 'signOut',
    deleting: pending === 'delete',
  };
}
