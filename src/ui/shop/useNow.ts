import { useEffect, useState } from 'react';

/**
 * The current time in ms, re-read every `intervalMs` while `enabled` (countdowns). When disabled
 * it keeps the last value and runs no timer.
 */
export function useNow(intervalMs: number, enabled = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const tick = () => setNow(Date.now());
    // The first read is async too, so a countdown that switches on catches up at once.
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, intervalMs);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [enabled, intervalMs]);
  return now;
}
