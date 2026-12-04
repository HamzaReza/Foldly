/** Persisted store keys in AsyncStorage. */
export const STORAGE_KEYS = {
  settings: 'foldly.settings',
  progress: 'foldly.progress',
  game: 'foldly.game',
} as const;

/** The game snapshot is written at most this often (and flushed when the app goes to the background). */
export const SNAPSHOT_DEBOUNCE_MS = 400;
