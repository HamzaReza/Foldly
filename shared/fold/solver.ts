import { ceilDiv, cellsToBits, MAX_FOLDS_NATURAL } from './grid';
import { axisValue, canonicalAxisCode, configFromState, foldAxisCode } from './signature';
import type { FoldState, GameAction, Level } from './types';

export type SolveStatus = 'solved' | 'exhausted' | 'capped';

export interface SolveResult {
  /** solved: optimal in actions. exhausted: proof that no solution exists under the cap. capped: budget hit (no proof). */
  status: SolveStatus;
  actions: GameAction[];
  nodes: number;
  folds: number;
  punches: number;
}

export interface SearchStart {
  w0: number;
  h0: number;
  xc: number;
  yc: number;
  cw: number;
  ch: number;
  /** Holed bits. */
  lo: number;
  hi: number;
  targetLo: number;
  targetHi: number;
  /** Punches still allowed from this state. */
  punchesLeft: number;
}

export interface SolverOptions {
  /** Max stored nodes (deterministic; never wall-clock). */
  nodeBudget?: number;
  /** Max folds on any path from the start. */
  maxFolds?: number;
  /** Prune any path whose lower bound exceeds this many actions. */
  upperBound?: number;
}

export const DEFAULT_NODE_BUDGET = 300_000;
/** On-device slice size; one slice stays well under ~8 ms of JS time. */
export const SLICE_NODES = 2_000;

const MAX_CHILDREN = (MAX_FOLDS_NATURAL + 2) * 2 + 64;
/** lcm(1..16); per-cell weights are floor(SCALE / reach) so the bound stays integer-only. */
const SCALE = 720720;
const INF = 0xffff;
const ACT_FOLD = 64;

/**
 * Best-first (A*) search by total actions (folds and punches cost 1 each) with a consistent lower
 * bound, so the first solution popped is optimal in actions, exactly like breadth-first search but
 * with far fewer nodes. Neighbour order is fixed (folds v then h, k ascending, side L then R; then
 * punches by y then x) and ties break by insertion order, so results are identical on every device.
 */
export class FoldSearch {
  private readonly s: SearchStart;
  private readonly budget: number;
  private readonly maxFolds: number;
  private readonly upperBound: number;
  private readonly cap: number;

  private readonly xc: Int32Array;
  private readonly yc: Int32Array;
  private readonly cw: Uint8Array;
  private readonly ch: Uint8Array;
  private readonly lo: Uint32Array;
  private readonly hi: Uint32Array;
  private readonly g: Uint8Array;
  private readonly p: Uint8Array;
  private readonly fd: Uint8Array;
  private readonly f: Uint16Array;
  private readonly parent: Int32Array;
  private readonly act: Uint8Array;
  private readonly heap: Int32Array;
  private heapSize = 0;
  private count = 0;
  /** Per canonical fold configuration: indices of stored nodes (for hole-superset dominance). */
  private readonly seen = new Map<number, number[]>();
  private result: SolveResult | null = null;

  private readonly xv = new Int8Array(8);
  private readonly yv = new Int8Array(8);
  private readonly posLo = new Uint32Array(64);
  private readonly posHi = new Uint32Array(64);
  private readonly classCount = new Uint8Array(8);
  /** Per cell: the largest column-set × row-set rectangle inside the target that contains it. */
  private readonly reach = new Uint8Array(64);
  /** Unholed target cells grouped by reach (index = reach). */
  private readonly byReach = new Uint8Array(65);
  private maxReach = 1;

  constructor(start: SearchStart, opts: SolverOptions = {}) {
    this.s = start;
    this.budget = opts.nodeBudget ?? DEFAULT_NODE_BUDGET;
    this.maxFolds = Math.min(opts.maxFolds ?? MAX_FOLDS_NATURAL, MAX_FOLDS_NATURAL);
    this.upperBound = opts.upperBound ?? INF;
    this.cap = start.punchesLeft;
    const capacity = this.budget + MAX_CHILDREN + 1;
    this.xc = new Int32Array(capacity);
    this.yc = new Int32Array(capacity);
    this.cw = new Uint8Array(capacity);
    this.ch = new Uint8Array(capacity);
    this.lo = new Uint32Array(capacity);
    this.hi = new Uint32Array(capacity);
    this.g = new Uint8Array(capacity);
    this.p = new Uint8Array(capacity);
    this.fd = new Uint8Array(capacity);
    this.f = new Uint16Array(capacity);
    this.parent = new Int32Array(capacity);
    this.act = new Uint8Array(capacity);
    this.heap = new Int32Array(capacity);
    this.computeReach();
    this.init();
  }

  /**
   * Every layer group is (columns) × (rows), and a punch only lands where the whole group is in the
   * target, so cell u can never be holed by a group larger than the biggest such rectangle through u.
   */
  private computeReach(): void {
    const { w0, h0, targetLo, targetHi } = this.s;
    const inT = (c: number, r: number): boolean => {
      const id = r * w0 + c;
      return id < 32 ? ((targetLo >>> id) & 1) === 1 : ((targetHi >>> (id - 32)) & 1) === 1;
    };
    for (let rows = 1; rows < 1 << h0; rows++) {
      let nRows = 0;
      for (let r = 0; r < h0; r++) if ((rows >> r) & 1) nRows++;
      let cols = 0;
      let nCols = 0;
      for (let c = 0; c < w0; c++) {
        let all = true;
        for (let r = 0; r < h0 && all; r++) if ((rows >> r) & 1 && !inT(c, r)) all = false;
        if (all) {
          cols |= 1 << c;
          nCols++;
        }
      }
      const size = nRows * nCols;
      if (size === 0) continue;
      for (let r = 0; r < h0; r++) {
        if (!((rows >> r) & 1)) continue;
        for (let c = 0; c < w0; c++) {
          if (!((cols >> c) & 1)) continue;
          const id = r * w0 + c;
          if (size > this.reach[id]!) this.reach[id] = size;
          if (size > this.maxReach) this.maxReach = size;
        }
      }
    }
  }

  private init(): void {
    const s = this.s;
    // Holes outside the target can never be removed by search, so no solution exists.
    if ((s.lo & ~s.targetLo) >>> 0 || (s.hi & ~s.targetHi) >>> 0) {
      this.result = this.finish('exhausted', -1);
      return;
    }
    const h = this.heuristic(s.xc, s.yc, s.cw, s.ch, s.lo, s.hi, 0, 0);
    if (h >= INF || h > this.upperBound) {
      this.result = this.finish('exhausted', -1);
      return;
    }
    const i = this.store(s.xc, s.yc, s.cw, s.ch, s.lo, s.hi, 0, 0, 0, h, -1, 0);
    if (h === 0) {
      this.result = this.finish('solved', i);
      return;
    }
    this.seen.set(this.configKey(s.xc, s.yc, s.cw, s.ch), [i]);
    this.heapPush(i);
  }

  /** Runs until the search ends or about `maxNodes` more nodes were stored; null means "not done yet". */
  step(maxNodes: number): SolveResult | null {
    if (this.result) return this.result;
    const stopAt = this.count + maxNodes;
    while (this.heapSize > 0) {
      if (this.count >= this.budget) {
        this.result = this.finish('capped', -1);
        return this.result;
      }
      const i = this.heapPop();
      if (this.isGoal(i)) {
        this.result = this.finish('solved', i);
        return this.result;
      }
      const found = this.expand(i);
      if (found >= 0) {
        this.result = this.finish('solved', found);
        return this.result;
      }
      if (this.count >= stopAt) return null;
    }
    this.result = this.finish('exhausted', -1);
    return this.result;
  }

  run(): SolveResult {
    let r: SolveResult | null = null;
    while (!r) r = this.step(this.budget);
    return r;
  }

  /** Mirror-canonical configuration key; both axis codes are < 2^24, so the key is an exact integer. */
  private configKey(xc: number, yc: number, cw: number, ch: number): number {
    return canonicalAxisCode(xc, this.s.w0, cw) * 0x1000000 + canonicalAxisCode(yc, this.s.h0, ch);
  }

  private isGoal(i: number): boolean {
    return this.lo[i] === this.s.targetLo && this.hi[i] === this.s.targetHi;
  }

  /**
   * Lower bound on remaining actions. With L = the largest layer group now, every fold at most
   * doubles it, so after k more folds a punch holes at most L·2^k cells, and never more than the
   * reach of the cells it holes. Punches needed ≥ Σ 1 / min(reach(u), L·2^k) over unholed target
   * cells u; the bound is the min over k of k + that. Consistent: it drops ≤ 1 per action.
   */
  private heuristic(
    xc: number,
    yc: number,
    cw: number,
    ch: number,
    lo: number,
    hi: number,
    p: number,
    fd: number,
  ): number {
    const ulo = (this.s.targetLo & ~lo) >>> 0;
    const uhi = (this.s.targetHi & ~hi) >>> 0;
    if (ulo === 0 && uhi === 0) return 0;
    const punchesLeft = this.cap - p;
    if (punchesLeft <= 0) return INF;
    const br = this.byReach;
    br.fill(0, 0, this.maxReach + 1);
    for (let b = ulo; b !== 0; b = (b & (b - 1)) >>> 0) br[this.reach[31 - Math.clz32(b & -b)]!]!++;
    for (let b = uhi; b !== 0; b = (b & (b - 1)) >>> 0) br[this.reach[63 - Math.clz32(b & -b)]!]!++;
    const l = this.maxClass(xc, this.s.w0, cw) * this.maxClass(yc, this.s.h0, ch);
    const kMax = Math.min(this.maxFolds - fd, cw - 1 + (ch - 1));
    let best = INF;
    for (let k = 0; k <= kMax; k++) {
      const per = l << k;
      let sum = 0;
      for (let m = 1; m <= this.maxReach; m++) {
        const cnt = br[m]!;
        if (cnt) sum += cnt * Math.floor(SCALE / (m < per ? m : per));
      }
      const need = ceilDiv(sum, SCALE);
      if (need <= punchesLeft && k + need < best) best = k + need;
      if (per >= this.maxReach) break;
    }
    return best;
  }

  private maxClass(code: number, n: number, size: number): number {
    const cc = this.classCount;
    cc.fill(0, 0, size);
    let m = 0;
    for (let i = 0; i < n; i++) {
      const v = axisValue(code, i);
      const c = ++cc[v]!;
      if (c > m) m = c;
    }
    return m;
  }

  /** Returns the index of a goal child whose f equals the parent's f (provably optimal), or -1. */
  private expand(i: number): number {
    const s = this.s;
    const xc = this.xc[i]!;
    const yc = this.yc[i]!;
    const cw = this.cw[i]!;
    const ch = this.ch[i]!;
    const lo = this.lo[i]!;
    const hi = this.hi[i]!;
    const g = this.g[i]! + 1;
    const p = this.p[i]!;
    const fd = this.fd[i]!;
    const fParent = this.f[i]!;

    if (fd < this.maxFolds) {
      for (let axis = 0; axis < 2; axis++) {
        const size = axis === 0 ? cw : ch;
        for (let k = 1; k < size; k++) {
          for (let side = 0; side < 2; side++) {
            const sd = side === 0 ? 'L' : 'R';
            const newSize = Math.max(k, size - k);
            const nxc = axis === 0 ? foldAxisCode(xc, s.w0, cw, k, sd) : xc;
            const nyc = axis === 1 ? foldAxisCode(yc, s.h0, ch, k, sd) : yc;
            const ncw = axis === 0 ? newSize : cw;
            const nch = axis === 1 ? newSize : ch;
            this.child(
              nxc,
              nyc,
              ncw,
              nch,
              lo,
              hi,
              g,
              p,
              fd + 1,
              i,
              ACT_FOLD + axis * 32 + k * 2 + side,
            );
          }
        }
      }
    }

    if (p < this.cap) {
      const xv = this.xv;
      const yv = this.yv;
      for (let c = 0; c < s.w0; c++) xv[c] = axisValue(xc, c);
      for (let r = 0; r < s.h0; r++) yv[r] = axisValue(yc, r);
      const n = cw * ch;
      this.posLo.fill(0, 0, n);
      this.posHi.fill(0, 0, n);
      for (let r = 0; r < s.h0; r++) {
        for (let c = 0; c < s.w0; c++) {
          const pos = xv[c]! + yv[r]! * cw;
          const id = r * s.w0 + c;
          if (id < 32) this.posLo[pos] = (this.posLo[pos]! | (1 << id)) >>> 0;
          else this.posHi[pos] = (this.posHi[pos]! | (1 << (id - 32))) >>> 0;
        }
      }
      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          const pos = x + y * cw;
          const mlo = this.posLo[pos]!;
          const mhi = this.posHi[pos]!;
          // Only punch where every layer belongs to the target and something new gets holed.
          if ((mlo & ~s.targetLo) >>> 0 || (mhi & ~s.targetHi) >>> 0) continue;
          const nlo = (lo | mlo) >>> 0;
          const nhi = (hi | mhi) >>> 0;
          if (nlo === lo && nhi === hi) continue;
          const j = this.child(xc, yc, cw, ch, nlo, nhi, g, p + 1, fd, i, x + y * 8);
          if (j >= 0 && nlo === s.targetLo && nhi === s.targetHi && g === fParent) return j;
        }
      }
    }
    return -1;
  }

  private child(
    xc: number,
    yc: number,
    cw: number,
    ch: number,
    lo: number,
    hi: number,
    g: number,
    p: number,
    fd: number,
    parent: number,
    act: number,
  ): number {
    const h = this.heuristic(xc, yc, cw, ch, lo, hi, p, fd);
    if (h >= INF) return -1;
    const f = g + h;
    if (f > this.upperBound) return -1;
    // Same configuration with a superset of holes and no more actions, punches or folds: anything
    // this child can still do, that node can do at no greater cost (punches that hole nothing new
    // are simply skipped), so this child is dominated.
    const key = this.configKey(xc, yc, cw, ch);
    let list = this.seen.get(key);
    if (list) {
      for (let t = 0; t < list.length; t++) {
        const e = list[t]!;
        if (
          this.g[e]! <= g &&
          this.p[e]! <= p &&
          this.fd[e]! <= fd &&
          (lo & ~this.lo[e]!) >>> 0 === 0 &&
          (hi & ~this.hi[e]!) >>> 0 === 0
        ) {
          return -1;
        }
      }
    } else {
      list = [];
      this.seen.set(key, list);
    }
    const j = this.store(xc, yc, cw, ch, lo, hi, g, p, fd, f, parent, act);
    list.push(j);
    this.heapPush(j);
    return j;
  }

  private store(
    xc: number,
    yc: number,
    cw: number,
    ch: number,
    lo: number,
    hi: number,
    g: number,
    p: number,
    fd: number,
    f: number,
    parent: number,
    act: number,
  ): number {
    const j = this.count++;
    this.xc[j] = xc;
    this.yc[j] = yc;
    this.cw[j] = cw;
    this.ch[j] = ch;
    this.lo[j] = lo;
    this.hi[j] = hi;
    this.g[j] = g;
    this.p[j] = p;
    this.fd[j] = fd;
    this.f[j] = f;
    this.parent[j] = parent;
    this.act[j] = act;
    return j;
  }

  /** Min-heap: lower f first, then deeper (higher g), then earlier insertion. */
  private less(a: number, b: number): boolean {
    const fa = this.f[a]!;
    const fb = this.f[b]!;
    if (fa !== fb) return fa < fb;
    const ga = this.g[a]!;
    const gb = this.g[b]!;
    if (ga !== gb) return ga > gb;
    return a < b;
  }

  private heapPush(i: number): void {
    const hp = this.heap;
    let k = this.heapSize++;
    hp[k] = i;
    while (k > 0) {
      const parent = (k - 1) >> 1;
      if (!this.less(hp[k]!, hp[parent]!)) break;
      const t = hp[k]!;
      hp[k] = hp[parent]!;
      hp[parent] = t;
      k = parent;
    }
  }

  private heapPop(): number {
    const hp = this.heap;
    const top = hp[0]!;
    const last = hp[--this.heapSize]!;
    if (this.heapSize > 0) {
      hp[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1;
        const r = l + 1;
        let m = k;
        if (l < this.heapSize && this.less(hp[l]!, hp[m]!)) m = l;
        if (r < this.heapSize && this.less(hp[r]!, hp[m]!)) m = r;
        if (m === k) break;
        const t = hp[k]!;
        hp[k] = hp[m]!;
        hp[m] = t;
        k = m;
      }
    }
    return top;
  }

  private finish(status: SolveStatus, goal: number): SolveResult {
    const actions: GameAction[] = [];
    let folds = 0;
    let punches = 0;
    for (let i = goal; i > 0 && this.parent[i]! >= 0; i = this.parent[i]!) {
      const a = this.act[i]!;
      if (a >= ACT_FOLD) {
        const code = a - ACT_FOLD;
        actions.push({
          t: 'fold',
          axis: code >= 32 ? 'h' : 'v',
          k: (code & 31) >> 1,
          side: code & 1 ? 'R' : 'L',
        });
        folds++;
      } else {
        actions.push({ t: 'punch', x: a & 7, y: a >> 3 });
        punches++;
      }
    }
    actions.reverse();
    return { status, actions, nodes: this.count, folds, punches };
  }
}

export function searchStartFromState(
  state: FoldState,
  target: Uint8Array,
  punchesLeft: number,
): SearchStart {
  const { xc, yc, cw, ch } = configFromState(state);
  const [lo, hi] = cellsToBits(state.holed);
  const [targetLo, targetHi] = cellsToBits(target);
  return { w0: state.w0, h0: state.h0, xc, yc, cw, ch, lo, hi, targetLo, targetHi, punchesLeft };
}

/** Synchronous solve from any game state (tests, generator, Cloud Functions). */
export function solveFromState(
  state: FoldState,
  target: Uint8Array,
  punchesLeft: number,
  opts: SolverOptions = {},
): SolveResult {
  return new FoldSearch(searchStartFromState(state, target, punchesLeft), opts).run();
}

/** Solves a level from its unfolded start under its punch cap. */
export function solveLevel(level: Level, opts: SolverOptions = {}): SolveResult {
  const n = level.w * level.h;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let c = 0; c < level.w; c++) xs.push(c);
  for (let r = 0; r < level.h; r++) ys.push(r);
  let xc = 0;
  let yc = 0;
  xs.forEach((v, i) => (xc |= v << (3 * i)));
  ys.forEach((v, i) => (yc |= v << (3 * i)));
  const [targetLo, targetHi] = cellsToBits(level.target.subarray(0, n));
  return new FoldSearch(
    {
      w0: level.w,
      h0: level.h,
      xc: xc >>> 0,
      yc: yc >>> 0,
      cw: level.w,
      ch: level.h,
      lo: 0,
      hi: 0,
      targetLo,
      targetHi,
      punchesLeft: level.punchCap,
    },
    opts,
  ).run();
}
