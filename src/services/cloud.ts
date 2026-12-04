/**
 * Starts the Firebase features (spec §20): the SDK, the auth listener, cloud-save sync and
 * leaderboard submission. Called once from the root layout after the stores have loaded; it is
 * synchronous and makes no request itself, so startup never waits for the network. Without a
 * Firebase config the account stays `disabled` and the game plays as before.
 */
import { useAccountStore } from '@/state/accountStore';
import { logger } from '@/utils/logger';

import { startAccount } from './account';
import { startCloudSync } from './cloudSync';
import { initFirebaseSdk } from './firebase';
import { startScoreSubmission } from './leaderboard';

/** Survives Fast Refresh, so the listeners are attached once per JS context. */
const holder = globalThis as typeof globalThis & { __foldlyCloudStarted?: boolean };

export function initFirebase(): void {
  if (holder.__foldlyCloudStarted === true) return;
  holder.__foldlyCloudStarted = true;
  try {
    if (initFirebaseSdk() === null) {
      useAccountStore.setState({ status: 'disabled', user: null });
      return;
    }
    useAccountStore.setState({ status: 'guest' });
    startCloudSync();
    startScoreSubmission();
    startAccount();
  } catch (error: unknown) {
    logger.error('Firebase start failed', error);
    useAccountStore.setState({ status: 'disabled', user: null });
  }
}
