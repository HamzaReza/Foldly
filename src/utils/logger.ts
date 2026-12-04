type LogArgs = readonly unknown[];

const isDev = typeof __DEV__ !== 'undefined' && __DEV__;

/** Dev-only logger. Every method is a no-op in release builds. */
export const logger = {
  debug: (...args: LogArgs): void => {
    if (isDev) console.debug('[foldly]', ...args);
  },
  info: (...args: LogArgs): void => {
    if (isDev) console.info('[foldly]', ...args);
  },
  warn: (...args: LogArgs): void => {
    if (isDev) console.warn('[foldly]', ...args);
  },
  error: (...args: LogArgs): void => {
    if (isDev) console.error('[foldly]', ...args);
  },
};
