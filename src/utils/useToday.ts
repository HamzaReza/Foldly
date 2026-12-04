import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { localDateKey, msUntilNextLocalMidnight } from './date';

/**
 * Today's local date key, kept current: it re-reads the clock at local midnight and whenever the
 * app returns to the foreground (the clock or time zone may have changed while it was away).
 */
export function useToday(): string {
  const [today, setToday] = useState(() => localDateKey(Date.now()));

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = (): void => {
      if (timer !== null) clearTimeout(timer);
      const now = Date.now();
      setToday(localDateKey(now));
      timer = setTimeout(refresh, msUntilNextLocalMidnight(now) + 1000);
    };
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      if (timer !== null) clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  return today;
}
