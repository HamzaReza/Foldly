/** FNV-1a 32-bit hash of a string. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export interface Rng {
  /** Unsigned 32-bit integer. */
  next(): number;
  /** Integer in [0, n). */
  int(n: number): number;
}

/** mulberry32: tiny, fast, and integer-only, so Hermes and Node produce identical sequences. */
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
  return { next, int: (n: number) => next() % n };
}

const LEVEL_SALT = 'foldly:level:v1:';
const DAILY_SALT = 'foldly:daily:v1:';

export const levelSeed = (level: number): number => hashString(`${LEVEL_SALT}${level}`);

/** Seed for the daily puzzle of a `YYYY-MM-DD` date key. */
export const dailySeed = (dateKey: string): number => hashString(`${DAILY_SALT}${dateKey}`);
