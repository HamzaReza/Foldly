/**
 * Level source: levels 1–300 are decoded from the pre-generated table (every target unique up to
 * mirror images and turns); later levels are generated deterministically from the level number,
 * re-seeded if their target repeats one of the 300, and cached for the session (spec §7.6).
 */
import { decodeLevel, generateUniqueLevel, levelKey, type Level } from '@shared/fold';

import { LEVEL_DATA } from './levels.generated';

export const PRECOMPUTED_LEVELS = LEVEL_DATA.length;

const cache = new Map<number, Level>();
let precomputedKeys: Set<string> | null = null;

/** Target keys of the precomputed levels (built once, on the first level above 300). */
function precomputedTargets(): Set<string> {
  if (precomputedKeys === null) {
    precomputedKeys = new Set(LEVEL_DATA.map((s) => levelKey(decodeLevel(s))));
  }
  return precomputedKeys;
}

export function getLevel(levelNumber: number): Level {
  const n = Math.max(1, Math.floor(levelNumber));
  const cached = cache.get(n);
  if (cached !== undefined) return cached;
  const encoded = LEVEL_DATA[n - 1];
  const level =
    encoded !== undefined ? decodeLevel(encoded) : generateUniqueLevel(n, precomputedTargets()).level;
  cache.set(n, level);
  return level;
}

/** Prepares a level ahead of time (the next one, during the win reveal). */
export function prefetchLevel(levelNumber: number): void {
  getLevel(levelNumber);
}
