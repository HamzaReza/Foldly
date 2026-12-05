/**
 * The signed-in account and cloud-sync status (spec §20.2). Nothing is persisted: it is runtime
 * state written by the services (`src/services/account.ts`,
 * `cloudSync.ts`). Startup never waits for it: the app opens as a guest (or `disabled` without a
 * Firebase config) and the auth listener moves it to `signedIn` once Firebase restores a session.
 */
import { create } from 'zustand';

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
}

export type AccountStore = AccountState;

export const useAccountStore = create<AccountStore>()(() => ({
  // `initFirebase` moves this to `guest` once the SDK is configured.
  status: 'disabled',
  user: null,
  syncState: 'idle',
  lastSyncAt: null,
}));

export const selectAccountStatus = (s: AccountStore): AccountStatus => s.status;
export const selectAccountUser = (s: AccountStore): AccountUser | null => s.user;
export const selectSyncState = (s: AccountStore): SyncState => s.syncState;
export const selectLastSyncAt = (s: AccountStore): number | null => s.lastSyncAt;
