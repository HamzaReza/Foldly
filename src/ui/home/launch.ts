import { unwrapDevLaunchURL } from 'expo-linking';

/**
 * True when the app was opened by a link to a screen other than Home (`foldly://daily`, or the
 * dev client's `http://host:8081/--/levels`). Home then never jumps into a level on its first
 * mount (DECISIONS 47 applies to plain launches only): the player came for that screen and
 * reaches Home through its Back button.
 */
export function launchedIntoRoute(url: string | null): boolean {
  if (url === null || url === '') return false;
  const target = unwrapDevLaunchURL(url);
  const match = /^([a-z][a-z0-9+.-]*):\/\/([^?#]*)/i.exec(target);
  if (match === null) return false;
  const scheme = match[1]!.toLowerCase();
  let rest = match[2]!;
  if (scheme === 'http' || scheme === 'https') {
    // Drop the host; the dev server marks the app path with `/--/`.
    const slash = rest.indexOf('/');
    rest = slash === -1 ? '' : rest.slice(slash);
    rest = rest.startsWith('/--/') ? rest.slice(3) : '';
  }
  return rest.replace(/^\/+|\/+$/g, '') !== '';
}
