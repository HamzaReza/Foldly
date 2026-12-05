/**
 * Plays the capture level on the phone from a plan made by plan.ts, with computed taps:
 *   --mode shots  takes 1-fold, 2-punch and 3-unfold (plus alternates of the reveal)
 *   --mode clip1  records foldly_clip1.mp4 while it plays on a fixed schedule, and writes the
 *                 actual tap times to clip1-log.json next to the clip
 *
 * Usage: node scripts/capture/drive.mjs --plan <plan.json> --mode shots|clip1 --shots-dir <dir>
 *          --clips-dir <dir> --work-dir <dir> [--serial eb88d0bf] [--dry-run]
 *
 * Safety: scripts/capture/fg.sh runs before every `input` and every screencap / screenrecord start; when
 * it fails (anything but Foldly's MainActivity in front) nothing else is tapped, the recorder is
 * stopped and the process exits 3. Only the board, the Fold | Punch toolbar and (to recover a
 * half-played level) Restart are ever tapped. A sheet that does not match the plan exits 4.
 */
import { Buffer } from 'node:buffer';
import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { detectBoard, readTarget } from './detect-board.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PACKAGE = 'com.foldly.paper.app';
const FG = join(REPO, 'handoff', 'fg.sh');
/** Calibration: shift the taps when the sheet centre is off by more than this (px). */
const SHIFT_PX = 6;
/** Calibration: abort when the sheet size is off by more than this share. */
const SCALE_TOLERANCE = 0.03;
/** Cold start into the level: splash, store hydration, first frame. */
const OPEN_WAIT_MS = 7000;
/** Reveal captures after the final punch tap (ms); the main 3-unfold is the one nearest MAIN. */
const REVEAL_SHOTS_MS = [1300, 1900, 2500];
const REVEAL_MAIN_MS = 1900;

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const DRY = args.includes('--dry-run');
const SERIAL = arg('--serial', 'eb88d0bf');
const MODE = arg('--mode');
const plan = JSON.parse(readFileSync(arg('--plan'), 'utf8'));
const SHOTS_DIR = arg('--shots-dir', join(REPO, 'store-listing', 'assets', 'screenshots', 'raw', 'en'));
const CLIPS_DIR = arg('--clips-dir', join(REPO, 'scripts', 'promo', 'raw'));
const WORK_DIR = arg('--work-dir', join(REPO, 'scripts', 'capture', 'out'));

class StopError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

const sleep = (ms) => new Promise((done) => setTimeout(done, Math.max(0, ms)));
const say = (s) => console.log(s);
const adbArgs = (rest) => ['-s', SERIAL, ...rest];

function adb(rest, options = {}) {
  if (DRY) {
    say(`  [dry] adb ${adbArgs(rest).join(' ')}`);
    return Buffer.alloc(0);
  }
  const r = spawnSync('adb', adbArgs(rest), { maxBuffer: 64 * 1024 * 1024, ...options });
  if (r.status !== 0) {
    throw new StopError(`adb ${rest.join(' ')} failed: ${String(r.stderr ?? '').trim()}`, 1);
  }
  return r.stdout;
}

/** scripts/capture/fg.sh: exit 0 only with Foldly's MainActivity focused; otherwise stop everything. */
function fg() {
  if (DRY) {
    say('  [dry] scripts/capture/fg.sh');
    return;
  }
  const r = spawnSync('bash', [FG], { encoding: 'utf8' });
  if (r.status !== 0) {
    throw new StopError(`foreground check failed, focused: ${String(r.stdout).trim() || '(none)'}`, 3);
  }
}

function tap(x, y, label) {
  fg();
  if (DRY) say(`  [dry] tap (${x}, ${y})  ${label}`);
  else adb(['shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y))]);
}

function screencap(file) {
  fg();
  if (DRY) {
    say(`  [dry] screencap -> ${file}`);
    return;
  }
  writeFileSync(file, adb(['exec-out', 'screencap', '-p']));
}

/** A screencap that runs in the background (for the reveal burst). */
function screencapAsync(file) {
  fg();
  if (DRY) {
    say(`  [dry] screencap (background) -> ${file}`);
    return Promise.resolve();
  }
  return new Promise((done, fail) => {
    const child = spawn('adb', adbArgs(['exec-out', 'screencap', '-p']));
    const out = createWriteStream(file);
    child.stdout.pipe(out);
    child.on('error', fail);
    child.on('close', (code) => (code === 0 ? done() : fail(new StopError(`screencap -> ${file} failed`, 1))));
  });
}

/** Cold start straight into the level (a fresh Play screen, no stale navigation stack). */
async function openLevel() {
  say(`Opening level ${plan.level} (cold start, deep link)`);
  adb(['shell', 'am', 'force-stop', PACKAGE]);
  adb(['shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', `foldly://play?level=${plan.level}`, PACKAGE]);
  if (DRY) say(`  [dry] wait ${OPEN_WAIT_MS} ms`);
  else await sleep(OPEN_WAIT_MS);
  fg();
}

/** Measures the sheet; returns the tap offset {dx, dy} or throws. Restarts a half-played level once. */
async function calibrate(tag) {
  const file = join(WORK_DIR, `calib-${tag}.png`);
  const predicted = plan.sheet;
  if (DRY) {
    screencap(file);
    say(`  [dry] check the Target minimap reads ${plan.targetCells.join('')} (level ${plan.level})`);
    say(`  [dry] detect sheet in rows ${plan.band.top}-${plan.band.bottom}, expect ${JSON.stringify(predicted)}`);
    return { dx: 0, dy: 0 };
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    screencap(file);
    const seen = await readTarget(file, plan.minimap, plan.w, plan.h);
    if (seen.join('') !== plan.targetCells.join('')) {
      throw new StopError(
        `calibration: the Target minimap is not level ${plan.level}'s (seen ${seen.join('')}, ` +
          `want ${plan.targetCells.join('')}); is the level unlocked (demo seed applied)? See ${file}`,
        4,
      );
    }
    const found = await detectBoard(file, { bandTop: plan.band.top, bandBottom: plan.band.bottom });
    if (found === null) throw new StopError(`calibration: no paper sheet on ${file}`, 4);
    const scale = found.width / predicted.width;
    const dx = found.x + found.width / 2 - (predicted.x + predicted.width / 2);
    const dy = found.y + found.height / 2 - (predicted.y + predicted.height / 2);
    say(
      `  sheet measured ${JSON.stringify(found)} vs predicted ${JSON.stringify(predicted)}: ` +
        `centre offset (${dx.toFixed(1)}, ${dy.toFixed(1)}) px, scale ${scale.toFixed(3)}`,
    );
    if (scale < 1 - SCALE_TOLERANCE && attempt === 0) {
      // A smaller sheet: the level was resumed half played. Restart it (no dialog without power-ups).
      say('  sheet is folded (a resumed game): tapping Restart');
      tap(plan.restart.x, plan.restart.y, 'Restart');
      await sleep(1500);
      continue;
    }
    if (Math.abs(scale - 1) > SCALE_TOLERANCE) {
      throw new StopError(
        `calibration: sheet scale ${scale.toFixed(3)} is not the plan's (layout or insets differ); ` +
          `see ${file}. Not tapping.`,
        4,
      );
    }
    const shift = Math.abs(dx) > SHIFT_PX || Math.abs(dy) > SHIFT_PX;
    if (shift) say(`  shifting board taps by (${Math.round(dx)}, ${Math.round(dy)}) px`);
    return shift ? { dx: Math.round(dx), dy: Math.round(dy) } : { dx: 0, dy: 0 };
  }
  throw new StopError('calibration: the sheet is still folded after Restart', 4);
}

const boardKinds = new Set(['crease', 'arrow', 'punch']);
const pointOf = (step, offset) =>
  boardKinds.has(step.kind) ? { x: step.x + offset.dx, y: step.y + offset.dy } : { x: step.x, y: step.y };

async function runShots() {
  await openLevel();
  const offset = await calibrate('shots');
  let firstPunchDone = false;
  let foldShotDone = false;
  for (const step of plan.steps) {
    const p = pointOf(step, offset);
    say(`- ${step.label}`);
    tap(p.x, p.y, step.label);
    if (step.kind === 'crease' && !foldShotDone) {
      // 1-fold: the first crease selected on the full sheet, both fold arrows showing.
      if (!DRY) await sleep(700);
      screencap(join(SHOTS_DIR, '1-fold.png'));
      foldShotDone = true;
      continue;
    }
    if (step.kind === 'punch' && !step.final && !firstPunchDone) {
      // 2-punch: Punch mode on the folded stack, right after the first punch (holes showing).
      if (!DRY) await sleep(step.waitMs);
      screencap(join(SHOTS_DIR, '2-punch.png'));
      firstPunchDone = true;
      continue;
    }
    if (step.final) {
      // 3-unfold: the revealed pattern with confetti, before the win overlay (at overlayMs).
      const t0 = performance.now();
      const shots = [];
      for (const at of REVEAL_SHOTS_MS) {
        if (!DRY) await sleep(at - (performance.now() - t0));
        const file = join(WORK_DIR, `3-unfold-${at}ms.png`);
        shots.push({ at: Math.round(performance.now() - t0), file, done: screencapAsync(file) });
      }
      await Promise.all(shots.map((s) => s.done));
      const main = shots.reduce((a, b) => (Math.abs(b.at - REVEAL_MAIN_MS) < Math.abs(a.at - REVEAL_MAIN_MS) ? b : a));
      if (!DRY) copyFileSync(main.file, join(SHOTS_DIR, '3-unfold.png'));
      say(`  3-unfold.png = ${main.file} (taken ${main.at} ms after the final punch; alternates in ${WORK_DIR})`);
      say(`  reveal at ${plan.win.revealMs} ms, win overlay at ${plan.win.overlayMs} ms`);
      continue;
    }
    if (!DRY) await sleep(step.waitMs);
  }
}

async function runClip1() {
  await openLevel();
  const offset = await calibrate('clip1');
  const seconds = plan.clipSeconds;
  const remote = '/sdcard/foldly_clip1.mp4';
  const local = join(CLIPS_DIR, 'foldly_clip1.mp4');
  fg();
  say(`Recording foldly_clip1.mp4 (${seconds} s)`);
  const recArgs = adbArgs(['shell', 'screenrecord', '--size', '864x1920', '--bit-rate', '12000000', '--time-limit', String(seconds), remote]);
  let recorder = null;
  const t0 = performance.now();
  if (DRY) say(`  [dry] adb ${recArgs.join(' ')}  (background)`);
  else recorder = spawn('adb', recArgs, { stdio: 'ignore' });
  const recorderDone = recorder === null ? Promise.resolve() : new Promise((done) => recorder.on('exit', done));
  const now = () => (performance.now() - t0) / 1000;
  const log = { level: plan.level, clipSeconds: seconds, offset, win: plan.win, steps: [] };
  try {
    for (const step of plan.steps) {
      const p = pointOf(step, offset);
      if (!DRY) await sleep(step.clipAt * 1000 - (performance.now() - t0));
      const start = now();
      tap(p.x, p.y, step.label);
      const done = now();
      log.steps.push({ kind: step.kind, label: step.label, final: step.final, x: p.x, y: p.y, plannedAt: step.clipAt, startAt: Number(start.toFixed(3)), doneAt: Number(done.toFixed(3)) });
      say(`- t=${DRY ? step.clipAt.toFixed(1) : done.toFixed(2)}s ${step.label}`);
      if (!DRY) await sleep(step.waitMs);
    }
  } catch (error) {
    if (!DRY) spawnSync('adb', adbArgs(['shell', 'pkill', '-2', 'screenrecord']));
    throw error;
  }
  say('  waiting for the recording to end (win reveal, overlay, stars)');
  await recorderDone;
  if (!DRY) await sleep(1000);
  adb(['pull', remote, local]);
  adb(['shell', 'rm', '-f', remote]);
  const logFile = join(CLIPS_DIR, 'clip1-log.json');
  if (!DRY) writeFileSync(logFile, `${JSON.stringify(log, null, 2)}\n`);
  say(`  wrote ${local} and ${logFile} (host times from the recorder start)`);
}

async function main() {
  if (MODE !== 'shots' && MODE !== 'clip1') throw new StopError('--mode shots|clip1', 2);
  for (const dir of [SHOTS_DIR, CLIPS_DIR, WORK_DIR]) if (!DRY) mkdirSync(dir, { recursive: true });
  if (MODE === 'shots') await runShots();
  else await runClip1();
}

main().catch((error) => {
  console.error(`STOP: ${error.message}`);
  process.exit(error instanceof StopError ? error.code : 1);
});
