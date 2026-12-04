/**
 * `firebase/auth` resolves to `@firebase/auth`'s `react-native` build in Metro (package exports,
 * `react-native` condition), which exports `getReactNativePersistence`. The package's top-level
 * `types` entry wins in TypeScript and describes the browser build, so the export is declared here.
 */
import type { Persistence, ReactNativeAsyncStorage } from 'firebase/auth';

declare module 'firebase/auth' {
  export function getReactNativePersistence(storage: ReactNativeAsyncStorage): Persistence;
}
