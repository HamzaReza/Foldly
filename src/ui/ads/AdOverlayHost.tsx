import { finishMockAd, useMockAdStore } from '@/services/ads.mock';

import { MockAdOverlay } from './MockAdOverlay';

/**
 * Mounted once in the root layout, above every screen: shows the mock ad of a debug build while
 * one is up (real ads are their own Activity and need no host). Renders nothing otherwise.
 */
export function AdOverlayHost() {
  const current = useMockAdStore((s) => s.current);
  if (current === null) return null;
  return <MockAdOverlay key={current.id} format={current.format} onClose={finishMockAd} />;
}
