import type { Level } from './types';

/**
 * Compact level string: `<w><h><hard>.<cap>.<parActions>.<parFolds>.<parPunches>.<target hex>`.
 * Target bits are packed little-endian by cell id into hex nibbles.
 */
export function encodeLevel(level: Level): string {
  const n = level.w * level.h;
  let hex = '';
  for (let i = 0; i < n; i += 4) {
    let nib = 0;
    for (let b = 0; b < 4 && i + b < n; b++) if (level.target[i + b]) nib |= 1 << b;
    hex += nib.toString(16);
  }
  return `${level.w}${level.h}${level.hard ? 1 : 0}.${level.punchCap}.${level.parActions}.${level.parFolds}.${level.parPunches}.${hex}`;
}

export function decodeLevel(s: string): Level {
  const parts = s.split('.');
  if (parts.length !== 6) throw new Error(`decodeLevel: bad level string "${s}"`);
  const [head, cap, pa, pf, pp, hex] = parts as [string, string, string, string, string, string];
  const w = Number(head[0]);
  const h = Number(head[1]);
  const n = w * h;
  const target = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const nib = parseInt(hex[i >> 2]!, 16);
    target[i] = (nib >> (i & 3)) & 1;
  }
  return {
    w,
    h,
    target,
    punchCap: Number(cap),
    parActions: Number(pa),
    parFolds: Number(pf),
    parPunches: Number(pp),
    hard: head[2] === '1',
  };
}
