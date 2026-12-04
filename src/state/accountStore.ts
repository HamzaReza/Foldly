/**
 * The signed-in account and cloud-sync status (spec §20.2). Only `signInCardDismissed` is
 * persisted; the rest is runtime state written by the services (`src/services/account.ts`,
 * `cloudSync.ts`). Startup never waits for it: the app opens as a guest (or `disabled` without a
 * Firebase config) and the auth listener moves it to `signedIn` once Firebase restores a session.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { STORAGE_KEYS } from '@/config/constants';

import { createPersistStorage } from './storage';

export type AccountStatus = 'disabled' | 'guest' | 'signingIn' | 'signedIn';

export interface AccountUser {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

export type SyncState = 'idle' | 'syncing' | 'error';

export interface AccountState {
  status: AccountStatus;
  user: AccountUser | null;
  syncState: SyncState;
  /** When the cloud save was last pulled and pushed successfully (ms), this session. */
  lastSyncAt: number | null;
  /** The Home sign-in card was closed by the player. */
  signInCardDismissed: boolean;
}

export interface AccountStore extends AccountState {
  dismissSignInCard: () => void;
}

interface AccountPersisted {
  signInCardDismissed: boolean;
}

export const ACCOUNT_VERSION = 1;

export const useAccountStore = create<AccountStore>()(
  persist<AccountStore, [], [], AccountPersisted>(
    (set) => ({
      // `initFirebase` moves this to `guest` once the SDK is configured.
      status: 'disabled',
      user: null,
      syncState: 'idle',
      lastSyncAt: null,
      signInCardDismissed: false,
      dismissSignInCard: () => set({ signInCardDismissed: true }),
    }),
    {
      name: STORAGE_KEYS.account,
      version: ACCOUNT_VERSION,
      storage: createPersistStorage<AccountPersisted>(),
      partialize: (s) => ({ signInCardDismissed: s.signInCardDismissed }),
      merge: (persisted, current) => ({
        ...current,
        signInCardDismissed:
          typeof persisted === 'object' &&
          persisted !== null &&
          (persisted as Partial<AccountPersisted>).signInCardDismissed === true,
      }),
    },
  ),
);

export const selectAccountStatus = (s: AccountStore): AccountStatus => s.status;
export const selectAccountUser = (s: AccountStore): AccountUser | null => s.user;
export const selectSyncState = (s: AccountStore): SyncState => s.syncState;
export const selectLastSyncAt = (s: AccountStore): number | null => s.lastSyncAt;
export const selectSignInCardDismissed = (s: AccountStore): boolean => s.signInCardDismissed;
