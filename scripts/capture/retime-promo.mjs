/**
 * Lines the clip-1 scenes of scripts/promo/scenes.json (fold, punch, unfold) up with the moments
 * of the real capture: the in/out points and the sound cues follow the tap times in clip1-log.json
 * (written by drive.mjs), or the planned times of plan.json with --planned.
 *
 * Host times count from the screenrecord launch; the video starts a little later. With the clip
 * at hand the offset is measured: the first visible change after the still opening is the first
 * crease highlight, which lands right after that tap.
 *
 * Usage: node scripts/capture/retime-promo.mjs --log scripts/promo/raw/clip1-log.json
 *          [--clip scripts/promo/raw/foldly_clip1.mp4] [--scenes scripts/promo/scenes.json]
 *        node scripts/capture/retime-promo.mjs --planned <plan.json>
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
/** Engine timings (src/render/timings.ts): fold sound start, punch contact, unfold step, stars. */
const FOLD_SOUND_S = 0.04;
const FOLD_S = 0.42;
const PUNCH_CONTACT_S = 0.14;
const PUNCH_END_S = 0.39;
const UNFOLD_STEP_S = 0.36;
/** Typical screenrecord start-up when the clip cannot be measured. */
const DEFAULT_LATENCY_S = 0.4;

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const r2 = (v) => Math.round(v * 100) / 100;

/** Seconds from the recorder launch to the clip's first frame, measured on the clip. */
function measureLatency(clip, firstTapDone) {
  const r = spawnSync(
    'ffmpeg',
    ['-hide_banner', '-nostdin', '-i', clip, '-vf', "select='gt(scene\\,0.0008)',showinfo", '-f', 'null', '-'],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  const times = [...String(r.stderr).matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1]));
  const change = times.find((t) => t > 0.3);
  if (change === undefined) return null;
  const latency = firstTapDone - change;
  return latency > -0.3 && latency < 2.5 ? latency : null;
}

function events() {
  const planned = arg('--planned');
  if (planned !== undefined) {
    const plan = JSON.parse(readFileSync(planned, 'utf8'));
    return {
      steps: plan.steps.map((s) => ({ kind: s.kind, final: s.final, at: s.clipAt })),
      win: plan.win,
      latency: 0,
      source: `planned times of ${planned}`,
    };
  }
  const logFile = arg('--log') ?? join(REPO, 'scripts', 'promo', 'raw', 'clip1-log.json');
  const log = JSON.parse(readFileSync(logFile, 'utf8'));
  const clip = arg('--clip') ?? join(dirname(logFile), 'foldly_clip1.mp4');
  // The tap lands at the end of `input tap` (its start-up is most of the command's time).
  const steps = log.steps.map((s) => ({ kind: s.kind, final: s.final, at: s.doneAt - 0.05 }));
  let latency = DEFAULT_LATENCY_S;
  let how = 'default';
  if (existsSync(clip)) {
    const measured = measureLatency(clip, steps[0].at);
    if (measured !== null) {
      latency = measured;
      how = 'measured';
    }
  }
  console.log(`recorder latency ${latency.toFixed(2)} s (${how})`);
  return { steps, win: log.win, latency, source: logFile };
}

function main() {
  const scenesFile = arg('--scenes') ?? join(REPO, 'scripts', 'promo', 'scenes.json');
  const config = JSON.parse(readFileSync(scenesFile, 'utf8'));
  const { steps: raw, win, latency, source } = events();
  const steps = raw.map((s) => ({ ...s, at: s.at - latency }));
  const of = (kind) => steps.filter((s) => s.kind === kind);
  const creases = of('crease');
  const arrows = of('arrow');
  const mode = of('mode')[0];
  const punches = of('punch');
  const final = punches.find((s) => s.final) ?? punches[punches.length - 1];
  if (creases.length === 0 || arrows.length === 0 || mode === undefined || final === undefined) {
    throw new Error('the log needs crease, arrow, mode and punch steps');
  }
  const folds = arrows.length;
  const reveal = final.at + win.revealMs / 1000;
  const overlay = final.at + win.overlayMs / 1000;

  const clip = arg('--clip') ?? join(REPO, 'scripts', 'promo', 'raw', 'foldly_clip1.mp4');
  let clipEnd = Infinity;
  if (arg('--planned') === undefined && existsSync(clip)) {
    const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', clip], { encoding: 'utf8' });
    const duration = Number(probe.stdout);
    if (Number.isFinite(duration) && duration > 0) clipEnd = duration - 0.1;
  }

  const update = {
    fold: {
      in: Math.max(0.3, creases[0].at - 0.8),
      out: arrows[arrows.length - 1].at + FOLD_S + 0.6,
      sfx: [
        ...creases.map((s) => ({ sound: 'crease', at: r2(s.at) })),
        ...arrows.map((s) => ({ sound: 'fold', at: r2(s.at + FOLD_SOUND_S) })),
      ].sort((a, b) => a.at - b.at),
    },
    punch: {
      in: mode.at - 0.6,
      out: final.at + PUNCH_END_S + 0.06,
      sfx: [
        { sound: 'tap', at: r2(mode.at) },
        ...punches.map((s) => ({ sound: 'punch', at: r2(s.at + PUNCH_CONTACT_S) })),
      ],
    },
    unfold: {
      in: final.at + 0.3,
      // End just before the win dialog covers the board, then hold the revealed pattern.
      out: Math.min(clipEnd, overlay - 0.15),
      hold: 1.2,
      sfx: [
        ...Array.from({ length: folds }, (_, i) => ({
          sound: 'unfold',
          at: r2(final.at + PUNCH_END_S + i * UNFOLD_STEP_S),
        })),
        { sound: 'win', at: r2(reveal) },
        ...win.starsMs.map((ms) => ({ sound: 'star', at: r2(final.at + ms / 1000) })),
      ],
    },
  };
  for (const scene of config.scenes) {
    const next = update[scene.id];
    if (next === undefined || scene.clip !== 'foldly_clip1.mp4') continue;
    scene.in = r2(next.in);
    scene.out = r2(next.out);
    if (next.hold !== undefined) scene.hold = next.hold;
    scene.sfx = next.sfx.filter((e) => e.at >= scene.in && e.at < scene.out);
    console.log(`${scene.id}: ${scene.in}–${scene.out} s, ${scene.sfx.length} cues`);
  }
  // Same layout as the hand-written file: one sound cue per line.
  const json = JSON.stringify(config, null, 2).replace(
    /\{\s+"sound": ("[^"]+"),\s+"at": ([\d.]+)\s+\}/g,
    '{ "sound": $1, "at": $2 }',
  );
  writeFileSync(scenesFile, `${json}\n`);
  console.log(`updated ${scenesFile} from ${source}`);
}

main();
