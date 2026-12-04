/**
 * Prints, per difficulty band, how levels 1–N come out of the generator: grid, par, punch cap,
 * holes, solver nodes, seed attempts, fallbacks, and the node cost of a hint from the start state
 * (unbounded folds, the level's cap). Usage: yarn calibrate [maxLevel=300]
 */
import {
  BANDS,
  GENERATOR_ATTEMPTS,
  countCells,
  getLevelConfig,
  levelSeed,
  solveLevel,
  tryGenerate,
  generateLevel,
  generateUniqueLevel,
  levelKey,
  type Level,
} from '../shared/fold';

interface Row {
  level: number;
  level_: Level;
  attempts: number;
  fallback: boolean;
  /** Re-seeds because the target repeated an earlier level (as yarn gen:levels does). */
  dedupe: number;
  genMs: number;
  hintNodes: number;
  hintStatus: string;
  hintPar: number;
}

const maxLevel = Number(process.argv[2] ?? 300);
const rows: Row[] = [];
const used = new Set<string>();
const t0 = Date.now();
for (let n = 1; n <= maxLevel; n++) {
  const cfg = getLevelConfig(n);
  const seed = levelSeed(n);
  const start = Date.now();
  let level: Level | null = null;
  let attempts = 0;
  for (; attempts < GENERATOR_ATTEMPTS && !level; attempts++)
    level = tryGenerate(cfg, (seed + attempts) >>> 0);
  const fallback = !level;
  if (!level) level = generateLevel(cfg, seed);
  let dedupe = 0;
  if (used.has(levelKey(level))) {
    const unique = generateUniqueLevel(n, used);
    level = unique.level;
    dedupe = unique.retries;
  }
  used.add(levelKey(level));
  const genMs = Date.now() - start;
  const hint = solveLevel(level);
  rows.push({
    level: n,
    level_: level,
    attempts,
    fallback,
    dedupe,
    genMs,
    hintNodes: hint.nodes,
    hintStatus: hint.status,
    hintPar: hint.actions.length,
  });
}

const stat = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const pct = (p: number) => s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]!;
  return `min ${s[0]} · med ${pct(50)} · p90 ${pct(90)} · max ${s[s.length - 1]}`;
};
const hist = (xs: number[]) => {
  const m = new Map<number, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([k, v]) => `${k}:${v}`)
    .join(' ');
};

for (const band of BANDS) {
  const rs = rows.filter((r) => r.level >= band.from && r.level <= band.to);
  if (rs.length === 0) continue;
  const L = rs.map((r) => r.level_);
  console.log(`\n== Levels ${band.from}–${band.to} (${rs.length}) ==`);
  console.log(
    `  grids        ${hist(L.map((l) => l.w * 10 + l.h)).replace(/(\d)(\d):/g, '$1×$2:')}`,
  );
  console.log(
    `  par actions  ${stat(L.map((l) => l.parActions))}   [${hist(L.map((l) => l.parActions))}]`,
  );
  console.log(`  par folds    ${hist(L.map((l) => l.parFolds))}`);
  console.log(`  punch cap    ${hist(L.map((l) => l.punchCap))}`);
  console.log(`  target holes ${stat(L.map((l) => countCells(l.target)))}`);
  console.log(
    `  seed tries   ${stat(rs.map((r) => r.attempts))}   fallbacks: ${rs.filter((r) => r.fallback).length}   repeat re-seeds: ${rs.filter((r) => r.dedupe > 0).length}`,
  );
  console.log(`  gen ms       ${stat(rs.map((r) => r.genMs))}`);
  console.log(`  hint nodes   ${stat(rs.map((r) => r.hintNodes))}   (from start, unbounded folds)`);
  const shorter = rs.filter(
    (r) => r.hintStatus === 'solved' && r.hintPar < r.level_.parActions,
  ).length;
  const notSolved = rs.filter((r) => r.hintStatus !== 'solved').length;
  console.log(`  unbounded search shorter than par: ${shorter}   hint not solved: ${notSolved}`);
}
console.log(
  `\nHard levels: ${rows.filter((r) => r.level_.hard).length}. Total ${((Date.now() - t0) / 1000).toFixed(1)} s.`,
);
