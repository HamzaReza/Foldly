import * as SplashScreen from 'expo-splash-screen';

let revealed = false;

/**
 * Hides the native splash once the first screen has laid out (spec §10). Idempotent; the root
 * layout also calls it after a ~1.5 s safety timeout so the splash can never stay up.
 */
export function revealApp(): void {
  if (revealed) return;
  revealed = true;
  requestAnimationFrame(() => {
    SplashScreen.hide();
  });
}
