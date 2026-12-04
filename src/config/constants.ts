/** Persisted store keys in AsyncStorage. */
export const STORAGE_KEYS = {
  settings: 'foldly.settings',
  progress: 'foldly.progress',
  game: 'foldly.game',
  account: 'foldly.account',
  /** Per-account balances the device last synced against (cloud save merge, spec §20.3). */
  syncBaselines: 'foldly.syncBaselines',
  /** The last daily leaderboard read, shown offline (spec §20.5). */
  leaderboardCache: 'foldly.leaderboardCache',
} as const;

/** The game snapshot is written at most this often (and flushed when the app goes to the background). */
export const SNAPSHOT_DEBOUNCE_MS = 400;

/**
 * When false the client never calls `submitDailyScore` (no leaderboard submissions) and Phase 4
 * fulfils purchases on the device. `deleteMyAccount` is called either way (spec §20.4).
 */
export const USE_SERVER_FUNCTIONS = true;

/** Region of the Cloud Functions (v2). */
export const FUNCTIONS_REGION = 'us-central1';

/** Cloud save document format written by this client (`users/{uid}.saveVersion`). */
export const CLOUD_SAVE_VERSION = 1;

/** The cloud save is pushed at most this often while playing (and always on background). */
export const CLOUD_PUSH_INTERVAL_MS = 30_000;

/** A change waits at least this long before a push, so a burst of updates is one write. */
export const CLOUD_PUSH_MIN_DELAY_MS = 3_000;

/** Rows read for the daily leaderboard. */
export const LEADERBOARD_TOP = 50;
