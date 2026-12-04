import {
  applyAction,
  canPunch,
  createState,
  isWon,
  punchState,
  stateSignature,
  type FoldState,
  type GameAction,
} from '../shared/fold';

export function allMoves(s: FoldState): GameAction[] {
  const out: GameAction[] = [];
  for (const axis of ['v', 'h'] as const) {
    const size = axis === 'v' ? s.w : s.h;
    for (let k = 1; k < size; k++)
      for (const side of ['L', 'R'] as const) out.push({ t: 'fold', axis, k, side });
  }
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) out.push({ t: 'punch', x, y });
  return out;
}

/** Plain BFS over full per-cell states (punches only inside the target). Returns the optimal action count or -1. */
export function bruteForce(
  w: number,
  h: number,
  target: Uint8Array,
  cap: number,
  maxDepth = 10,
): number {
  const start = createState(w, h);
  let frontier: { s: FoldState; p: number }[] = [{ s: start, p: 0 }];
  const seen = new Set<string>([`${stateSignature(start)}|0`]);
  for (let d = 0; d <= maxDepth; d++) {
    const next: { s: FoldState; p: number }[] = [];
    for (const { s, p } of frontier) {
      if (isWon(s, target)) return d;
      for (const a of allMoves(s)) {
        if (a.t === 'punch') {
          if (p >= cap || !canPunch(s, a.x, a.y)) continue;
          if (punchState(s, a.x, a.y).affected.some((i) => !target[i])) continue;
        }
        const ns = applyAction(s, a);
        if (!ns) continue;
        const np = p + (a.t === 'punch' ? 1 : 0);
        const key = `${stateSignature(ns)}|${np}`;
        if (seen.has(key)) continue;
        seen.add(key);
        next.push({ s: ns, p: np });
      }
    }
    frontier = next;
  }
  return -1;
}

export function play(w: number, h: number, actions: GameAction[]): FoldState {
  let s: FoldState | null = createState(w, h);
  for (const a of actions) {
    s = applyAction(s!, a);
    if (!s) throw new Error(`illegal action ${JSON.stringify(a)}`);
  }
  return s!;
}

export function targetFrom(w: number, h: number, cells: number[]): Uint8Array {
  const t = new Uint8Array(w * h);
  for (const c of cells) t[c] = 1;
  return t;
}
