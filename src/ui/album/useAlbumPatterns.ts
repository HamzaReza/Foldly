import { useEffect, useState } from 'react';

import { getLevel, PRECOMPUTED_LEVELS } from '@/game/levels';

export interface Pattern {
  w: number;
  h: number;
  /** Length w*h, 1 = holed when unfolded. */
  target: Uint8Array;
}

/** Patterns already built this session (levels above 300 are generated, which takes a while). */
const built = new Map<number, Pattern>();

function patternOf(level: number): Pattern {
  const cached = built.get(level);
  if (cached !== undefined) return cached;
  const { w, h, target } = getLevel(level);
  const pattern = { w, h, target };
  built.set(level, pattern);
  return pattern;
}

/** The patterns of `levels` that are available now (every level up to 300, built ones above). */
function readyPatterns(levels: readonly number[]): ReadonlyMap<number, Pattern> {
  const out = new Map<number, Pattern>();
  for (const n of levels) {
    if (n <= PRECOMPUTED_LEVELS || built.has(n)) out.set(n, patternOf(n));
  }
  return out;
}

/**
 * The unfolded hole patterns of `levels` (the collected cards of one chapter; pass a memoised
 * array). Levels 1–300 decode at once; generated levels above 300 are built one per macrotask so
 * the album never freezes the JS thread, and their cards fill in as they arrive.
 */
export function useAlbumPatterns(levels: readonly number[]): ReadonlyMap<number, Pattern> {
  const [state, setState] = useState(() => ({ levels, patterns: readyPatterns(levels) }));
  // A new list (a card was added): derive again during render, before the effect below runs.
  let current = state;
  if (state.levels !== levels) {
    current = { levels, patterns: readyPatterns(levels) };
    setState(current);
  }

  useEffect(() => {
    const pending = levels.filter((n) => n > PRECOMPUTED_LEVELS && !built.has(n));
    if (pending.length === 0) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const step = (i: number): void => {
      if (cancelled || i >= pending.length) return;
      patternOf(pending[i]!);
      setState({ levels, patterns: readyPatterns(levels) });
      timer = setTimeout(() => step(i + 1), 0);
    };
    timer = setTimeout(() => step(0), 0);
    return () => {
      cancelled = true;
      if (timer !== null) clearTimeout(timer);
    };
  }, [levels]);

  return current.patterns;
}
